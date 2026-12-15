/** Modules that UXP provides inside Premiere Pro. */
declare module "premierepro" {
  const ppro: import("@adobe/premierepro").premierepro;
  export = ppro;
}

declare module "uxp" {
  export const host: { version: string };
  export const versions: { plugin: string };
}
