// This repository deploys to both sites. Each deployment can act only on its own sessions.
export const primary = "prj_bcLTEZ6CJvVoPO9ofDAnGHkCpwUi";
export const secondary = "prj_kJpcr1NKNby8kBR6FBPXz74CoFki";
export const team = "team_FKpR3juJEstRHMFvlNSCmbPc";

export function dogDenProject() {
  const id = process.env.VERCEL_PROJECT_ID;
  if (process.env.VERCEL_ENV !== "production") return null;
  if (id === primary) return { id, peer: secondary, origin: "https://dog-sitting-website-nine.vercel.app" };
  if (id === secondary) return { id, peer: primary, origin: "https://omahadogden.com" };
  return null;
}

export type DogDenProject = NonNullable<ReturnType<typeof dogDenProject>>;
