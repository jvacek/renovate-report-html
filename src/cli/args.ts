/**
 * A small stand-in for `node:util`'s `parseArgs`, which the standalone binary's engine doesn't
 * have. Supports `--name value`, `--name=value`, `-n value`, `-nvalue`, boolean flags and `--`.
 */

export interface OptionSpec {
  type: "string" | "boolean";
  short?: string;
}

type Values<S extends Record<string, OptionSpec>> = {
  [K in keyof S]?: S[K]["type"] extends "boolean" ? true : string;
};

/** The command line is wrong: print the message and the usage text. */
export class UsageError extends Error {
  override name = "UsageError";
}

export function parseArgs<const S extends Record<string, OptionSpec>>(
  argv: string[],
  spec: S,
): { values: Values<S>; positionals: string[] } {
  const values: Record<string, string | true> = {};
  const positionals: string[] = [];
  const byShort = new Map(Object.entries(spec).flatMap(([name, opt]) => (opt.short ? [[opt.short, name]] : [])));

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i] as string;
    if (arg === "--") {
      positionals.push(...argv.slice(i + 1));
      break;
    }
    let name: string | undefined;
    let inline: string | undefined;
    if (arg.startsWith("--")) {
      const eq = arg.indexOf("=");
      name = arg.slice(2, eq === -1 ? undefined : eq);
      if (eq !== -1) inline = arg.slice(eq + 1);
      if (!Object.hasOwn(spec, name)) throw new UsageError(`unknown option --${name}`);
    } else if (arg.startsWith("-") && arg.length > 1) {
      name = byShort.get(arg[1] as string);
      if (!name) throw new UsageError(`unknown option ${arg.slice(0, 2)}`);
      if (arg.length > 2) inline = arg.slice(2);
    } else {
      positionals.push(arg);
      continue;
    }

    const flag = arg.startsWith("--") ? `--${name}` : arg.slice(0, 2);
    if ((spec[name] as OptionSpec).type === "boolean") {
      if (inline !== undefined) throw new UsageError(`${flag} does not take a value`);
      values[name] = true;
    } else if (inline !== undefined) {
      values[name] = inline;
    } else if (i + 1 < argv.length) {
      values[name] = argv[++i] as string;
    } else {
      throw new UsageError(`${flag} needs a value`);
    }
  }
  return { values: values as Values<S>, positionals };
}
