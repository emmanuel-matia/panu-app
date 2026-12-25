import { Link } from "@tanstack/react-router";

import type { Audience, CallVideoQuality } from "@/lib/prefs";
import { Card, Note, SelectRow, ToggleRow, useSave } from "./controls";

const CALLERS: { value: Audience; label: string }[] = [
  { value: "everyone", label: "Tout le monde" },
  { value: "followers", label: "Mes abonnés seulement" },
  { value: "nobody", label: "Personne" },
];
const QUALITIES: { value: CallVideoQuality; label: string }[] = [
  { value: "auto", label: "Standard (360p)" },
  { value: "saver", label: "Économie de données (180p)" },
  { value: "high", label: "Haute qualité (720p)" },
];
const linkClass = "text-sm font-medium text-electric underline-offset-2 hover:underline";

/** Paramètres de Communication → Appels. */
export function CallPrefs() {
  const { prefs, save } = useSave();
  return (
    <>
      <Card title="Qui peut vous appeler">
        <SelectRow
          label="Appels entrants"
          hint="Vérifié par PANU avant de faire sonner votre téléphone. Les comptes bloqués ne peuvent jamais vous appeler."
          value={prefs.call_audience}
          options={CALLERS}
          onChange={(v) => save({ prefs: { call_audience: v } })}
        />
      </Card>
      <Card title="Sonnerie">
        <ToggleRow
          label="Vibration quand PANU est ouvert"
          hint="Quand PANU est fermé, la vibration suit les réglages de votre téléphone."
          checked={prefs.call_vibrate}
          onChange={(v) => save({ prefs: { call_vibrate: v } })}
        />
        <Note>
          Dans l'application Android, PANU utilise la sonnerie de votre téléphone et respecte le mode silencieux et « Ne pas
          déranger ». Un appel sans réponse s'arrête seul après 45 secondes et apparaît dans vos appels manqués.
        </Note>
        <Link to="/parametres/$section" params={{ section: "notifications" }} className={linkClass}>
          Autoriser ou couper la sonnerie sur cet appareil
        </Link>
      </Card>
    </>
  );
}

/** Paramètres de Communication → Appels vidéo. */
export function VideoCallPrefs() {
  const { prefs, save } = useSave();
  return (
    <Card title="Appels vidéo">
      <ToggleRow
        label="Démarrer avec la caméra allumée"
        hint="Désactivé : l'appel vidéo commence en audio et vous allumez la caméra quand vous voulez."
        checked={prefs.call_camera_on}
        onChange={(v) => save({ prefs: { call_camera_on: v } })}
      />
      <SelectRow
        label="Qualité de votre caméra"
        hint="Une qualité plus basse consomme moins de données et tient mieux sur un réseau faible."
        value={prefs.call_video_quality}
        options={QUALITIES}
        onChange={(v) => save({ prefs: { call_video_quality: v } })}
      />
      <Note>Appliqué à votre prochain appel. La vidéo reçue s'adapte automatiquement à votre connexion.</Note>
    </Card>
  );
}

/** Paramètres de Communication → Discussions. */
export function ChatPrefs() {
  const { settings, prefs, save } = useSave();
  return (
    <>
      <Card title="Alertes des messages">
        <ToggleRow
          label="Me prévenir des nouveaux messages"
          checked={settings.notify_messages}
          onChange={(v) => save({ notify_messages: v })}
        />
        <ToggleRow
          label="Aperçu des messages"
          hint="Affiche le début du message dans la notification. Désactivé : seul « Nouveau message » apparaît."
          checked={prefs.message_preview}
          onChange={(v) => save({ prefs: { message_preview: v } })}
        />
      </Card>
      <Card title="Confidentialité des discussions">
        <Link to="/parametres/$section" params={{ section: "blocage" }} className={`block ${linkClass}`}>Comptes bloqués</Link>
        <Link to="/parametres/$section" params={{ section: "statut-en-ligne" }} className={`block ${linkClass}`}>Statut en ligne</Link>
        <Link to="/parametres/$section" params={{ section: "trouver" }} className={`block ${linkClass}`}>Qui peut vous trouver et vous écrire</Link>
      </Card>
    </>
  );
}

/** Paramètres de Communication → Groupes : les groupes ne sont pas encore ouverts, aucun réglage n'est simulé. */
export function GroupPrefs() {
  return (
    <Card title="Groupes">
      <Note>
        Les discussions de groupe ne sont pas encore ouvertes sur PANU : il n'existe donc aucun groupe à régler pour
        l'instant. Dès leur ouverture, vous choisirez ici qui peut vous ajouter à un groupe et comment vous êtes prévenu.
      </Note>
      <Note>Vos conversations à deux, vos messages vocaux et vos appels fonctionnent déjà.</Note>
    </Card>
  );
}
