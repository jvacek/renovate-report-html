//! Standalone renovate-report-html: runs the shared JS CLI (src/cli/run.ts, bundled by
//! `pnpm build` into dist/binary/core.iife.js) in QuickJS. This file only supplies file
//! access, the `native` object that src/binary.ts expects. All behaviour lives in the JS.

use rquickjs::{CatchResultExt, Context, Ctx, Function, Object, Promise, Runtime, TypedArray};
use std::io::{self, ErrorKind, Write};
use std::path::{Component, Path, PathBuf};
use std::{env, fs, process};

const CORE: &str = include_str!("../../dist/binary/core.iife.js");

/// Throw `{ code, message }` with the code Node's fs would use, so messages match the Node CLI.
fn throw(ctx: &Ctx<'_>, err: io::Error) -> rquickjs::Error {
    let code = match err.kind() {
        ErrorKind::NotFound => "ENOENT",
        ErrorKind::PermissionDenied => "EACCES",
        ErrorKind::IsADirectory => "EISDIR",
        ErrorKind::NotADirectory => "ENOTDIR",
        _ => "EIO",
    };
    let error = Object::new(ctx.clone()).and_then(|obj| {
        obj.set("code", code)?;
        obj.set("message", err.to_string())?;
        Ok(obj)
    });
    match error {
        Ok(obj) => ctx.throw(obj.into_value()),
        Err(e) => e,
    }
}

/// Every regular file under `dir`, relative to it with `/`. Like Node's recursive readdir,
/// symlinks are neither followed nor listed.
fn list_files(dir: &Path, prefix: &str, files: &mut Vec<String>) -> io::Result<()> {
    for entry in fs::read_dir(dir)? {
        let entry = entry?;
        let kind = entry.file_type()?;
        let name = format!("{prefix}{}", entry.file_name().to_string_lossy());
        if kind.is_dir() {
            list_files(&entry.path(), &format!("{name}/"), files)?;
        } else if kind.is_file() {
            files.push(name);
        }
    }
    Ok(())
}

/// Absolute and without `.` or `..`, like Node's `path.resolve`.
fn resolve(path: &Path) -> io::Result<PathBuf> {
    let mut out = if path.is_absolute() {
        PathBuf::new()
    } else {
        env::current_dir()?
    };
    for part in path.components() {
        match part {
            Component::CurDir => {}
            Component::ParentDir => {
                out.pop();
            }
            other => out.push(other.as_os_str()),
        }
    }
    Ok(out)
}

/// Write `file` (relative to `dir`, with `/`) and return its absolute path, like Node's
/// `join(resolve(dir), file)`. Creates missing folders.
fn write_file(dir: &str, file: &str, text: &str) -> io::Result<String> {
    let path = resolve(&Path::new(dir).join(file))?;
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent)?;
    }
    fs::write(&path, text)?;
    Ok(path.to_string_lossy().into_owned())
}

fn install_native<'js>(ctx: &Ctx<'js>) -> rquickjs::Result<()> {
    let native = Object::new(ctx.clone())?;
    native.set(
        "readText",
        Function::new(ctx.clone(), |ctx: Ctx<'js>, path: String| {
            // Like Node's readFile(path, "utf8"), invalid UTF-8 becomes U+FFFD.
            fs::read(&path)
                .map(|bytes| String::from_utf8_lossy(&bytes).into_owned())
                .map_err(|e| throw(&ctx, e))
        })?,
    )?;
    native.set(
        "readBytes",
        Function::new(ctx.clone(), |ctx: Ctx<'js>, path: String| {
            let bytes = fs::read(&path).map_err(|e| throw(&ctx, e))?;
            TypedArray::<u8>::new(ctx, bytes)
        })?,
    )?;
    native.set(
        "listFiles",
        Function::new(ctx.clone(), |ctx: Ctx<'js>, dir: String| {
            let mut files = Vec::new();
            list_files(Path::new(&dir), "", &mut files).map_err(|e| throw(&ctx, e))?;
            Ok::<_, rquickjs::Error>(files)
        })?,
    )?;
    native.set(
        "writeFile",
        Function::new(
            ctx.clone(),
            |ctx: Ctx<'js>, dir: String, file: String, text: String| {
                write_file(&dir, &file, &text).map_err(|e| throw(&ctx, e))
            },
        )?,
    )?;
    // writeln! rather than println!, which panics (and so aborts) when stdout is closed, as in `| head`.
    native.set(
        "out",
        Function::new(ctx.clone(), |line: String| {
            let _ = writeln!(io::stdout(), "{line}");
        })?,
    )?;
    native.set(
        "err",
        Function::new(ctx.clone(), |line: String| {
            let _ = writeln!(io::stderr(), "{line}");
        })?,
    )?;
    ctx.globals().set("native", native)
}

fn run() -> Result<i32, String> {
    let rt = Runtime::new().map_err(|e| e.to_string())?;
    let context = Context::full(&rt).map_err(|e| e.to_string())?;
    context.with(|ctx| {
        let setup = || -> rquickjs::Result<Promise> {
            let argv: Vec<String> = env::args_os()
                .skip(1)
                .map(|arg| arg.to_string_lossy().into_owned())
                .collect();
            ctx.globals().set("argv", argv)?;
            install_native(&ctx)?;
            ctx.eval::<(), _>(CORE)?;
            let main: Function = ctx.globals().get("main")?;
            main.call(())
        };
        // `run` in src/cli/run.ts catches its own errors, so landing here means a bug.
        let promise = setup().catch(&ctx).map_err(|e| e.to_string())?;
        promise
            .finish::<i32>()
            .catch(&ctx)
            .map_err(|e| e.to_string())
    })
}

fn main() {
    let code = run().unwrap_or_else(|error| {
        let _ = writeln!(io::stderr(), "renovate-report-html: {error}");
        1
    });
    let _ = io::stdout().flush();
    process::exit(code);
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn resolve_matches_node_path_resolve() {
        let cwd = env::current_dir().unwrap();
        // Expected values are what Node's path.resolve returns for the same input.
        let cases = [
            ("a/../b/./out", cwd.join("b/out")),
            (".", cwd.clone()),
            ("", cwd.clone()),
            ("out/", cwd.join("out")),
            (
                "../..",
                cwd.parent().and_then(Path::parent).unwrap().to_path_buf(),
            ),
            ("/x/../y", PathBuf::from("/y")),
            ("/../..", PathBuf::from("/")),
            ("/a//b", PathBuf::from("/a/b")),
        ];
        for (input, expected) in cases {
            assert_eq!(
                resolve(Path::new(input)).unwrap(),
                expected,
                "resolve({input:?})"
            );
        }
    }

    /// A fresh directory under the system temp dir, removed when dropped.
    struct TempDir(PathBuf);

    impl TempDir {
        fn new(name: &str) -> Self {
            let dir = env::temp_dir().join(format!("rrh-test-{name}-{}", process::id()));
            let _ = fs::remove_dir_all(&dir);
            fs::create_dir_all(&dir).unwrap();
            TempDir(dir)
        }
    }

    impl Drop for TempDir {
        fn drop(&mut self) {
            let _ = fs::remove_dir_all(&self.0);
        }
    }

    #[test]
    fn list_files_recurses_with_slashes_and_skips_symlinks() {
        let tmp = TempDir::new("list");
        let dir = &tmp.0;
        fs::create_dir_all(dir.join("group/sub/deeper")).unwrap();
        fs::write(dir.join("top.png"), "").unwrap();
        fs::write(dir.join("group/sub.webp"), "").unwrap();
        fs::write(dir.join("group/sub/deeper/app"), "").unwrap();
        // Like Node's recursive readdir, neither a symlinked file nor a symlinked directory is listed.
        #[cfg(unix)]
        {
            std::os::unix::fs::symlink(dir.join("top.png"), dir.join("link.png")).unwrap();
            std::os::unix::fs::symlink(dir.join("group"), dir.join("linked-group")).unwrap();
        }

        let mut files = Vec::new();
        list_files(dir, "", &mut files).unwrap();
        files.sort();
        assert_eq!(files, ["group/sub.webp", "group/sub/deeper/app", "top.png"]);
    }

    #[test]
    fn list_files_reports_a_missing_directory() {
        let tmp = TempDir::new("missing");
        let err = list_files(&tmp.0.join("nope"), "", &mut Vec::new()).unwrap_err();
        assert_eq!(err.kind(), ErrorKind::NotFound);
    }

    #[test]
    fn write_file_creates_folders_and_returns_the_absolute_file() {
        let tmp = TempDir::new("write");
        let out = tmp.0.join("a/../b/out");
        let file = write_file(
            out.to_str().unwrap(),
            "badges/group/app/updates.svg",
            "<svg>",
        )
        .unwrap();
        assert_eq!(
            file,
            tmp.0
                .join("b/out/badges/group/app/updates.svg")
                .to_string_lossy()
        );
        assert_eq!(fs::read_to_string(&file).unwrap(), "<svg>");
    }
}
