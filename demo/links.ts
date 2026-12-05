// Addresses the demo links to.
export const REPOSITORY = 'https://github.com/Gleaming0427/videotex-ui';
/** The repository in the GitHub API, for its number of stars. */
export const REPOSITORY_API = 'https://api.github.com/repos/Gleaming0427/videotex-ui';
export const NPM = 'https://www.npmjs.com/package/videotex-ui';
/** The README, which is the documentation. */
export const DOCS = `${REPOSITORY}#readme`;
export const CHANGELOG = `${REPOSITORY}/blob/main/CHANGELOG.md`;
export const SPECS = `${REPOSITORY}/blob/main/docs/SPECS.md`;
export const LEGAL = `${REPOSITORY}/blob/main/docs/LEGAL.md`;
export const ISSUES = `${REPOSITORY}/issues`;

/** A section of the README. */
export const docs = (anchor: string) => `${REPOSITORY}#${anchor}`;

export const INSTALL = 'npm install videotex-ui';
/** The Minitel service of examples/service. */
export const SERVICE_EXAMPLE = `${REPOSITORY}/tree/main/examples/service`;
/** The example project of examples/vite, opened from GitHub. */
export const STACKBLITZ = 'https://stackblitz.com/github/Gleaming0427/videotex-ui/tree/main/examples/vite';
/** A folder of examples/ on GitHub, and opened on StackBlitz. */
export const exampleSource = (name: string) => `${REPOSITORY}/tree/main/examples/${name}`;
export const exampleStackBlitz = (name: string) => `https://stackblitz.com/github/Gleaming0427/videotex-ui/tree/main/examples/${name}`;
export const SHADCN = 'npx shadcn@latest add https://cdn.jsdelivr.net/npm/videotex-ui/r/videotex-ui.json';
