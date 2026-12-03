import Constants from 'expo-constants';
import { requireOptionalNativeModule } from 'expo';
import { cacheDirectory, createDownloadResumable, deleteAsync, getInfoAsync, makeDirectoryAsync, moveAsync, readDirectoryAsync } from 'expo-file-system/legacy';
import { CheckCircle2, Download, ExternalLink, RefreshCw, ShieldCheck } from 'lucide-react-native';
import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { Linking, Platform, View } from 'react-native';
import { fetchAppRelease, newerVersion, releaseChecksum, releasesUrl, type AppRelease } from '../data/app-release';
import { Button, Card, Loading, PageTitle, Row, Screen, Type, Warning } from '../ui/components';

type InstallResult = 'opened' | 'permission' | 'invalid' | 'unavailable';
const installer = Platform.OS === 'android' ? requireOptionalNativeModule<{
  install: (version: string, sha256: string, size: number) => Promise<InstallResult>;
  settings: () => Promise<boolean>;
}>('IrigoUpdates') : null;

let activeDownload: { name: string; progress: number } | undefined;
const downloadListeners = new Set<() => void>();
function observeDownload(listener: () => void) {
  downloadListeners.add(listener);
  return () => { downloadListeners.delete(listener); };
}
function setDownload(value: typeof activeDownload) {
  activeDownload = value;
  for (const listener of downloadListeners) listener();
}
const downloadSnapshot = () => activeDownload;

export function AppUpdates() {
  const installed = Constants.nativeAppVersion ?? Constants.expoConfig?.version ?? '0.0.0';
  const [release, setRelease] = useState<AppRelease>();
  const [checking, setChecking] = useState(true);
  const [installing, setInstalling] = useState(false);
  const task = useSyncExternalStore(observeDownload, downloadSnapshot, downloadSnapshot);
  const [ready, setReady] = useState(false);
  const [permission, setPermission] = useState(false);
  const [error, setError] = useState('');
  const checkRequest = useRef<AbortController | null>(null);
  const folder = cacheDirectory ? `${cacheDirectory}updates/` : undefined;
  const available = !!release && newerVersion(release.version, installed);
  const apk = release?.apk;
  const progress = task && task.name === apk?.name ? task.progress : undefined;
  const downloading = !!task;

  async function check() {
    checkRequest.current?.abort();
    const request = new AbortController();
    checkRequest.current = request;
    setChecking(true);
    setError('');
    const timeout = setTimeout(() => request.abort('timeout'), 10_000);
    try {
      const current = await fetchAppRelease(request.signal);
      if (checkRequest.current === request) setRelease(current);
    }
    catch { if (checkRequest.current === request) setError('La vérification de la dernière version a échoué.'); }
    finally {
      clearTimeout(timeout);
      if (checkRequest.current === request) { checkRequest.current = null; setChecking(false); }
    }
  }

  useEffect(() => {
    void check();
    return () => { const request = checkRequest.current; checkRequest.current = null; request?.abort(); };
  }, []);

  useEffect(() => {
    let active = true;
    setReady(false);
    setPermission(false);
    if (!downloading && available && folder && apk && installer) void getInfoAsync(folder + apk.name).then((info) => {
      if (active && info.exists && !info.isDirectory && info.size === apk.size) setReady(true);
    }).catch(() => {});
    return () => { active = false; };
  }, [available, folder, apk, downloading]);

  async function download() {
    if (!release || !apk || !folder || activeDownload) return;
    const target = folder + apk.name;
    const temporary = `${target}.part`;
    setError('');
    setDownload({ name: apk.name, progress: 0 });
    try {
      await makeDirectoryAsync(folder, { intermediates: true });
      const contents = await readDirectoryAsync(folder);
      await Promise.all(contents.filter((name) => name !== apk.name && /^Maine-en-route-v\d+\.\d+\.\d+-android\.apk(?:\.part)?$/.test(name))
        .map((name) => deleteAsync(folder + name, { idempotent: true })));
      const transfer = createDownloadResumable(apk.url, temporary, {}, ({ totalBytesWritten }) => {
        setDownload({ name: apk.name, progress: Math.min(99, Math.floor(totalBytesWritten / apk.size * 100)) });
      });
      const result = await transfer.downloadAsync();
      const file = await getInfoAsync(temporary);
      if (result?.status !== 200 || !file.exists || file.isDirectory || file.size !== apk.size) throw new Error('APK incomplet');
      await deleteAsync(target, { idempotent: true });
      await moveAsync({ from: temporary, to: target });
      setReady(true);
    } catch {
      await deleteAsync(temporary, { idempotent: true }).catch(() => {});
      setError('Le téléchargement a échoué. Vérifie la connexion et l’espace disponible.');
    } finally { setDownload(undefined); }
  }

  async function install() {
    if (!release || !installer || !folder || !apk || installing) return;
    setError('');
    setInstalling(true);
    const request = new AbortController();
    const timeout = setTimeout(() => request.abort(), 10_000);
    try {
      const result = await installer.install(release.version, await releaseChecksum(release, request.signal), apk.size);
      setPermission(result === 'permission');
      if (result === 'invalid') {
        await deleteAsync(folder + apk.name, { idempotent: true });
        setReady(false);
        setError('La vérification de l’APK a échoué. Télécharge à nouveau la mise à jour.');
      } else if (result === 'unavailable') setError('Le programme d’installation Android est indisponible.');
    } catch { setError('Impossible de vérifier l’intégrité du téléchargement.'); }
    finally { clearTimeout(timeout); setInstalling(false); }
  }

  return <Screen details>
    <PageTitle title="Mise à jour de l’app" back />
    <Card>
      <Row icon={CheckCircle2} title={`Version installée · ${installed}`} />
      {release ? <Row divider icon={available ? Download : CheckCircle2} title={available ? `Version ${release.version} disponible` : 'L’app est à jour'} /> : null}
    </Card>
    {checking ? <Loading label="Recherche de la dernière version" /> : null}
    {error ? <Warning text={error} /> : null}
    {available && apk && installer ? ready ? <>
      <Button title={installing ? 'Vérification du fichier…' : 'Installer la mise à jour'} icon={ShieldCheck} primary disabled={installing} onPress={() => void install()} />
      {permission ? <View style={{ gap: 8 }}>
        <Warning text="Autorise l’installation depuis Maine en route dans les réglages Android, puis reviens ici pour installer la mise à jour." />
        <Button title="Réglages d’installation" onPress={() => {
          void installer.settings().then((opened) => {
            if (!opened) setError('Les réglages Android sont indisponibles.');
          }).catch(() => setError('Les réglages Android sont indisponibles.'));
        }} />
      </View> : null}
    </> : <>
      <Button title={progress === undefined ? `Télécharger · ${Math.round(apk.size / 1_000_000)} Mo` : `Téléchargement · ${progress} %`}
        icon={Download} primary disabled={downloading} onPress={() => void download()} />
      <Type kind="small" muted>La signature de l’APK est vérifiée avant l’ouverture de l’installateur Android.</Type>
    </> : null}
    {available && Platform.OS === 'ios' ? <>
      <Type kind="small" muted>La distribution iOS de ce projet passe par le simulateur Xcode sur Mac.</Type>
      {release?.ios ? <Button title="Télécharger pour le simulateur" icon={Download} onPress={() =>
        void Linking.openURL(release.ios!).catch(() => setError('Impossible d’ouvrir le téléchargement.'))} /> : null}
    </> : null}
    <Button title="Vérifier à nouveau" icon={RefreshCw} disabled={checking || downloading || installing} onPress={() => void check()} />
    <Button title="Voir les versions sur GitHub" icon={ExternalLink} onPress={() => {
      void Linking.openURL(release?.url ?? releasesUrl).catch(() => setError('Impossible d’ouvrir GitHub.'));
    }} />
  </Screen>;
}
