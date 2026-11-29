/** The viewer template, imported as text by the CLI entries and inlined by the bundler. */
declare module "*.html" {
  const text: string;
  export default text;
}
