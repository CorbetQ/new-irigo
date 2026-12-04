import { router } from 'expo-router';
import { BellOff, LocateFixed, Radio, Settings2, Square } from 'lucide-react-native';
import { useState } from 'react';
import { Alert, Linking, Platform, StyleSheet, View } from 'react-native';
import { useFollow } from '../data/follow-state';
import { useTransit } from '../data/state';
import { allowNotifications } from '../data/notifications';
import { stagesFor } from '../data/navigation';
import { Button, Card, Chip, Empty, PageTitle, Row, Screen, Type, Warning } from '../ui/components';

export function LiveSettings() {
  const follow = useFollow();
  const { prefs, setAlight } = useTransit();
  const { session } = follow;
  const [busy, setBusy] = useState(false);
  const [permission, setPermission] = useState(false);
  const [error, setError] = useState('');
  const active = session && session.index < stagesFor(session.journey).length;
  const showing = session?.liveMode !== 'off';
  const background = session?.liveMode === 'background';

  async function update(action: 'display' | 'position') {
    if (busy) return;
    setBusy(true);
    setPermission(false);
    setError('');
    try {
      if (action === 'display' && showing) await follow.disableLive();
      else {
        const result = await (action === 'display' ? follow.enableLive() : follow.setBackground(!background));
        if (result === 'permission') {
          setPermission(true);
          setError(action === 'display' ? 'Autorise les notifications de suivi dans les réglages.'
            : 'Autorise la localisation pendant le suivi pour continuer lorsque l’écran est verrouillé.');
        } else if (result === 'unavailable') {
          setError(action === 'display' ? 'Le téléphone ne permet pas d’afficher le suivi en direct.'
            : 'L’actualisation avec la position en arrière-plan est indisponible.');
        }
      }
    } catch { setError('Le réglage du suivi n’a pas pu être appliqué.'); }
    finally { setBusy(false); }
  }

  function end() {
    Alert.alert('Arrêter le suivi ?', 'Tu peux relancer un itinéraire à tout moment.', [
      { text: 'Continuer', style: 'cancel' },
      { text: 'Arrêter le suivi', style: 'destructive', onPress: () => void follow.clear()
        .then(() => router.dismissTo('/')).catch(() => setError('Le suivi n’a pas pu être arrêté.')) },
    ]);
  }

  return <Screen details>
    <PageTitle title="Suivi en direct" back />
    <Card>
      <Row title="Rappel un arrêt avant la descente" subtitle="En arrière-plan, le rappel s’affiche en notification si le suivi avec position est activé." />
      <View style={styles.choices}>{([['off', 'Désactivé'], ['vibration', 'Vibration'], ['voice', 'Voix']] as const).map(([id, label]) =>
        <Chip key={id} pressed={(prefs.alight ?? 'off') === id} onPress={() => {
          setAlight(id);
          if (id !== 'off') void allowNotifications('journey').catch(() => {});
        }}>{label}</Chip>
      )}</View>
    </Card>
    {!active ? <Empty title="Aucun trajet en cours" action="Chercher un itinéraire" onPress={() => router.dismissTo('/journey')} /> : <>
      <Card><Row icon={Radio} title={Platform.OS === 'ios' ? 'Activité en direct' : 'Live Update'}
        subtitle="L’étape en cours et l’heure du prochain départ sur l’écran verrouillé."
        trailing={<Chip pressed={showing}>{showing ? 'Activé' : 'Désactivé'}</Chip>} />
        {showing ? <Row divider icon={LocateFixed} title="Actualiser en arrière-plan"
          subtitle="Utilise la position uniquement pendant ce trajet pour suivre la marche, le quai et la descente."
          trailing={<Chip pressed={background}>{background ? 'Activé' : 'Désactivé'}</Chip>} /> : null}
      </Card>
      <Button title={showing ? 'Masquer le suivi en direct' : 'Afficher sur l’écran verrouillé'}
        icon={showing ? BellOff : Radio} primary={!showing} disabled={busy} onPress={() => void update('display')} />
      {showing ? <Button title={background ? 'Couper la position en arrière-plan' : 'Activer la position en arrière-plan'}
        icon={LocateFixed} disabled={busy} onPress={() => void update('position')} /> : null}
      {error ? <Warning text={error} /> : null}
      {permission ? <Button title="Réglages du téléphone" icon={Settings2} onPress={() => void Linking.openSettings()} /> : null}
      <Type kind="small" muted>La disponibilité et l’affichage du suivi dépendent de la version et des réglages du téléphone.</Type>
      <View style={styles.stop}><Button title="Arrêter le suivi" icon={Square} disabled={busy} onPress={end} /></View>
    </>}
  </Screen>;
}

const styles = StyleSheet.create({
  stop: { alignItems: 'flex-start' },
  choices: { flexDirection: 'row', flexWrap: 'wrap', padding: 12, gap: 8 },
});
