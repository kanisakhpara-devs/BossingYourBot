// Which libraries an FTC project uses, read from its Gradle files without running Gradle.

export interface Library {
  group: string;
  name: string;
  version: string;
}

/** Android's own, Kotlin's tools and build plugins: nothing here can use them. */
const NOT_NEEDED = /^(androidx?\.|com\.android|com\.google\.android|org\.jetbrains\.kotlin\.)/;

/** Parts of the SDK that only the Robot Controller app uses. */
const APP_ONLY = /^org\.firstinspires\.ftc:(Blocks|Inspection|OnBotJava|RobotServer)$/;

/** Without comments, so that a line someone switched off does not count. */
const code = (text: string) => text.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:"'])\/\/.*$/gm, '$1');

export function librariesIn(...files: string[]): Library[] {
  const found = new Map<string, Library>();
  for (const text of files.map(code)) {
    // versions kept in a variable: ext.pedro = '2.0.0', def pedro = "2.0.0", val pedro = "2.0.0"
    const variables = Object.fromEntries(
      [...text.matchAll(/(?:ext\.|def\s+|val\s+|^\s*)(\w+)\s*=\s*["']([\w.+-]+)["']/gm)].map((m) => [
        m[1],
        m[2],
      ]),
    );
    for (const m of text.matchAll(
      /\b(?:implementation|api|compileOnly)\b[\s(]*(?:platform\()?["']([\w.-]+):([\w.-]+):([^"'@]+)(?:@\w+)?["']/g,
    )) {
      const version = m[3]!.replace(/\$\{?(\w+)\}?/g, (all, name: string) => variables[name] ?? all);
      const lib = { group: m[1]!, name: m[2]!, version };
      if (!NOT_NEEDED.test(lib.group) && !APP_ONLY.test(`${lib.group}:${lib.name}`) && !version.includes('$'))
        found.set(`${lib.group}:${lib.name}`, lib);
    }
  }
  return [...found.values()];
}

/** Where the project downloads from, besides Maven Central. */
export function repositoriesIn(...files: string[]): string[] {
  const urls = files
    .map(code)
    .flatMap((text) =>
      [...text.matchAll(/\burl\b[\s=(]*(?:uri\()?["'](https:\/\/[^"']+)["']/g)].map((m) =>
        m[1]!.replace(/\/$/, ''),
      ),
    );
  return [...new Set(urls)];
}

/** What a library itself needs, from its POM. */
export function needsOf(pom: string): Library[] {
  const property = (v: string) =>
    v.replace(/\$\{([^}]+)\}/g, (all, name: string) =>
      name === 'project.version'
        ? (/<version>([^<]+)</.exec(pom)?.[1] ?? all)
        : (new RegExp(`<${name}>([^<]+)<`).exec(pom)?.[1] ?? all),
    );
  // the rest is about building the library itself
  const own = pom.replace(/<(dependencyManagement|build|profiles|reporting|exclusions)>[\s\S]*?<\/\1>/g, '');
  return [...own.matchAll(/<dependency>([\s\S]*?)<\/dependency>/g)].flatMap(([, d]) => {
    const get = (tag: string) => property(new RegExp(`<${tag}>([^<]+)<`).exec(d!)?.[1]?.trim() ?? '');
    const lib = {
      group: get('groupId'),
      name: get('artifactId'),
      version: get('version').replace(/[[\]()]|,.*/g, ''),
    };
    if (/test|provided|system/.test(get('scope')) || get('optional') === 'true') return [];
    return lib.group && lib.name && lib.version && !NOT_NEEDED.test(lib.group) ? [lib] : [];
  });
}
