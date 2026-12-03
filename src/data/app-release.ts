export const releasesUrl = 'https://github.com/CorbetQ/new-irigo/releases';
const latestUrl = 'https://api.github.com/repos/CorbetQ/new-irigo/releases/latest';
const versionPattern = /^(\d{1,6})\.(\d{1,6})\.(\d{1,6})$/;
export const apkName = (version: string) => `Maine-en-route-v${version}-android.apk`;

export type AppRelease = {
  version: string;
  url: string;
  apk?: { name: string; url: string; size: number; sha256?: string };
  ios?: string;
  checksums?: string;
};

export function newerVersion(candidate: string, installed: string) {
  const next = versionPattern.exec(candidate);
  const current = versionPattern.exec(installed);
  if (!next || !current) return false;
  for (let part = 1; part <= 3; part++) {
    const difference = Number(next[part]) - Number(current[part]);
    if (difference) return difference > 0;
  }
  return false;
}

export function appRelease(payload: unknown): AppRelease {
  if (!payload || typeof payload !== 'object') throw new Error('Publication illisible');
  const data = payload as { tag_name?: unknown; draft?: unknown; prerelease?: unknown; assets?: unknown };
  const tag = typeof data.tag_name === 'string' ? data.tag_name : '';
  const version = tag.slice(1);
  if (!tag.startsWith('v') || !versionPattern.test(version) || data.draft !== false || data.prerelease !== false) {
    throw new Error('Publication illisible');
  }
  type Asset = { name?: unknown; browser_download_url?: unknown; digest?: unknown; size?: unknown; state?: unknown };
  const assets = Array.isArray(data.assets) ? data.assets.filter((entry) => entry && typeof entry === 'object') as Asset[] : [];
  const find = (name: string) => {
    const url = `${releasesUrl}/download/${tag}/${name}`;
    const asset = assets.find((item) => item.name === name && item.state === 'uploaded' && item.browser_download_url === url);
    return asset ? { asset, url } : undefined;
  };
  const file = find(apkName(version));
  const size = file?.asset.size;
  const installable = file && typeof size === 'number' && Number.isSafeInteger(size) && size > 0 && size <= 1_000_000_000;
  const digest = typeof file?.asset.digest === 'string' ? /^sha256:([a-f0-9]{64})$/i.exec(file.asset.digest)?.[1]?.toLowerCase() : undefined;
  return { version, url: `${releasesUrl}/tag/${tag}`,
    apk: installable ? { name: apkName(version), url: file.url, size, sha256: digest } : undefined,
    ios: find(`Maine-en-route-${tag}-ios-simulator.zip`)?.url,
    checksums: find('SHA256SUMS.txt')?.url };
}

export async function fetchAppRelease(signal: AbortSignal) {
  const response = await fetch(latestUrl, { signal, headers: { Accept: 'application/vnd.github+json' } });
  if (!response.ok) throw new Error('GitHub est indisponible');
  return appRelease(await response.json());
}

export async function releaseChecksum(release: AppRelease, signal: AbortSignal) {
  const { apk } = release;
  if (!apk) throw new Error('APK absent');
  if (apk.sha256) return apk.sha256;
  if (!release.checksums) throw new Error('Empreinte de vérification absente');
  const response = await fetch(release.checksums, { signal });
  if (!response.ok) throw new Error('Empreinte de vérification indisponible');
  const contents = await response.text();
  const records = contents.length <= 8192 ? contents.split(/\r?\n/).flatMap((line) => {
    const record = /^([a-f0-9]{64})\s+[ *]?(?:\.\/)?(\S+)$/i.exec(line.trim());
    return record?.[2] === apk.name ? [record[1].toLowerCase()] : [];
  }) : [];
  if (records.length !== 1) throw new Error('Empreinte de vérification illisible');
  return records[0];
}
