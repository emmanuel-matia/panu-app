/**
 * Documents juridiques officiels de PANU, transmis par l'éditeur (ETS GREEN MATIA).
 * Texte officiel conservé ; compléments uniquement sur demande explicite de l'éditeur.
 */

export const LEGAL_PUBLISHER = {
  name: "ETS GREEN MATIA",
  manager: "Emmanuel MATIA MBUNDU",
  rccm: "CD/MJM/RCCM/25-A-01657",
  address:
    "Kanda 3, Quartier Tshiya, Commune de Dibindi, Ville de Mbuji-Mayi, Province du Kasaï-Oriental, République démocratique du Congo.",
  email: "etsgreenmatia@gmail.com",
  effectiveDate: "2 novembre 2026",
  version: "1.0 – Projet de documents juridiques",
} as const;

/** Un bloc : paragraphe, liste à puces (`ul`) ou liste numérotée (`ol`). */
export type LegalBlock = string | { ul: string[] } | { ol: string[] } | { link: { text: string; href: string } };
export type LegalArticle = { title: string; blocks: LegalBlock[] };
export type LegalDocumentId = "cgu" | "confidentialite" | "cookies" | "communaute" | "abonnements" | "ia";
export type LegalDocument = {
  id: LegalDocumentId;
  number: number;
  title: string;
  shortTitle: string;
  path: "/conditions" | "/confidentialite" | "/cookies" | "/regles-communaute" | "/conditions-abonnement" | "/politique-ia";
  description: string;
  articles: LegalArticle[];
  /** Le texte reçu s'arrête avant la fin du document. */
  incomplete?: boolean;
};

const CGU: LegalDocument = {
  id: "cgu",
  number: 1,
  title: "Conditions générales d'utilisation (CGU)",
  shortTitle: "Conditions d'utilisation",
  path: "/conditions",
  description: "Les conditions générales d'utilisation de PANU, éditée par ETS GREEN MATIA.",
  articles: [
    {
      title: "Article 1 – Présentation de PANU",
      blocks: [
        "PANU est une plateforme numérique et sociale exploitée par ETS GREEN MATIA, établissement officiellement enregistré en République démocratique du Congo.",
        "PANU a pour objectif de favoriser la création de contenu, la communication, le partage de connaissances, l'entrepreneuriat, la créativité et les échanges entre les utilisateurs, particulièrement sur le continent africain.",
        "La plateforme propose notamment :",
        {
          ul: [
            "La publication de photos, vidéos et contenus écrits.",
            "Les profils personnels et professionnels.",
            "Les vidéos courtes et les stories.",
            "Les diffusions en direct.",
            "La messagerie et les interactions entre utilisateurs.",
            "Les outils de création et de modification assistés par intelligence artificielle.",
            "Les abonnements et fonctionnalités Premium et Pro.",
            "Les cadeaux virtuels et autres fonctionnalités de monétisation, lorsqu'elles sont activées.",
          ],
        },
      ],
    },
    {
      title: "Article 2 – Acceptation des conditions",
      blocks: [
        "Toute personne qui crée un compte ou utilise PANU accepte les présentes conditions générales.",
        "L'utilisateur doit consulter les conditions avant de créer son compte. Toute modification importante sera portée à sa connaissance.",
      ],
    },
    {
      title: "Article 3 – Création de compte",
      blocks: [
        "L'utilisateur s'engage à fournir des informations exactes et à jour.",
        "Il est responsable de la confidentialité de ses identifiants et des activités réalisées depuis son compte.",
        "Il est interdit :",
        {
          ul: [
            "De créer un compte dans le but d'usurper l'identité d'une autre personne.",
            "D'utiliser de fausses informations dans un but frauduleux.",
            "De créer plusieurs comptes pour contourner une sanction.",
            "D'utiliser PANU pour des activités illégales.",
          ],
        },
      ],
    },
    {
      title: "Article 4 – Responsabilité des publications",
      blocks: [
        "Chaque utilisateur reste responsable des contenus qu'il publie, transmet ou partage.",
        "L'utilisateur doit disposer des droits nécessaires pour publier ses photos, vidéos, musiques, textes et autres créations.",
        "Il ne doit pas publier de contenu portant atteinte aux droits d'autrui, à la vie privée, à la propriété intellectuelle ou à la dignité humaine.",
      ],
    },
    {
      title: "Article 5 – Utilisation des fonctionnalités",
      blocks: [
        "Les fonctionnalités de PANU peuvent évoluer.",
        "Certaines fonctions peuvent être gratuites, payantes, limitées ou temporairement indisponibles.",
        "Les fonctionnalités qui ne sont pas encore activées ne doivent pas être considérées comme des services disponibles.",
      ],
    },
    {
      title: "Article 6 – Suspension et fermeture de compte",
      blocks: [
        "ETS GREEN MATIA peut prendre des mesures proportionnées en cas de violation des présentes conditions, notamment :",
        {
          ul: [
            "Avertissement.",
            "Suppression ou restriction d'un contenu.",
            "Suspension temporaire.",
            "Désactivation de certaines fonctionnalités.",
            "Fermeture du compte dans les cas graves.",
          ],
        },
        "Lorsque cela est approprié, l'utilisateur sera informé du motif de la mesure et pourra demander un réexamen.",
      ],
    },
    {
      title: "Article 7 – Propriété intellectuelle",
      blocks: [
        "La marque PANU, son identité visuelle, son interface, ses éléments graphiques et ses éléments logiciels sont protégés conformément aux règles applicables.",
        "Les utilisateurs conservent leurs droits sur leurs propres créations.",
        "En publiant un contenu sur PANU, l'utilisateur accorde à la plateforme une autorisation non exclusive, mondiale et limitée à la durée nécessaire à l'exploitation du service, pour héberger, afficher, reproduire techniquement et distribuer ce contenu dans le cadre des fonctionnalités choisies par l'utilisateur.",
        "Cette autorisation ne constitue pas un transfert de propriété du contenu.",
      ],
    },
    {
      title: "Article 8 – Disponibilité du service",
      blocks: [
        "ETS GREEN MATIA s'efforce d'assurer le bon fonctionnement de PANU.",
        "Des interruptions peuvent survenir en raison de la maintenance, de problèmes techniques, de défaillances de prestataires ou d'événements indépendants de sa volonté.",
      ],
    },
    {
      title: "Article 9 – Modification des conditions",
      blocks: [
        "Les présentes conditions peuvent être modifiées pour tenir compte de l'évolution de PANU, des fonctionnalités et de la législation.",
        "La version actualisée sera accessible dans l'application.",
      ],
    },
    {
      title: "Article 10 – Droit applicable",
      blocks: [
        "Les présentes conditions sont régies par le droit applicable en République démocratique du Congo, notamment le Code du numérique, sous réserve des règles impératives applicables dans les autres pays où PANU sera proposé.",
      ],
    },
  ],
};

const CONFIDENTIALITE: LegalDocument = {
  id: "confidentialite",
  number: 2,
  title: "Politique de confidentialité et de protection des données",
  shortTitle: "Politique de confidentialité",
  path: "/confidentialite",
  description: "Comment ETS GREEN MATIA traite et protège les données personnelles des utilisateurs de PANU.",
  articles: [
    {
      title: "Article 1 – Engagement de confidentialité",
      blocks: [
        "ETS GREEN MATIA accorde une importance particulière à la protection des données personnelles des utilisateurs de PANU.",
        "La présente politique explique les catégories de données susceptibles d'être collectées, les raisons de leur utilisation et les droits des utilisateurs.",
      ],
    },
    {
      title: "Article 2 – Données susceptibles d'être collectées",
      blocks: [
        "Selon les fonctionnalités utilisées, PANU peut traiter :",
        "A. Informations de compte",
        {
          ul: [
            "Nom et prénom.",
            "Nom d'utilisateur.",
            "Adresse e-mail.",
            "Numéro de téléphone, lorsqu'il est fourni.",
            "Photo de profil et photo de couverture.",
          ],
        },
        "B. Informations de profil",
        {
          ul: [
            "Biographie.",
            "Ville et pays.",
            "Liens vers les réseaux sociaux.",
            "Informations professionnelles renseignées volontairement.",
          ],
        },
        "C. Contenus",
        {
          ul: [
            "Photos.",
            "Vidéos.",
            "Stories.",
            "Publications.",
            "Messages et commentaires.",
            "Contenus transmis au Studio IA.",
          ],
        },
        "D. Informations techniques",
        {
          ul: [
            "Type d'appareil.",
            "Système d'exploitation.",
            "Adresse IP, selon les traitements techniques.",
            "Journaux de connexion.",
            "Informations relatives aux erreurs et à la sécurité.",
          ],
        },
        "E. Informations commerciales",
        {
          ul: [
            "Type d'abonnement.",
            "Historique des transactions.",
            "Informations relatives aux cadeaux virtuels et à la monétisation, lorsque ces fonctionnalités sont activées.",
          ],
        },
        "Les informations bancaires complètes ne doivent pas être conservées par PANU si elles sont directement traitées par un prestataire de paiement.",
        "F. Contacts importés et invitations",
        "Lorsque vous autorisez l'importation de votre répertoire, PANU enregistre dans votre compte les noms des contacts, leurs numéros de téléphone au format international, leurs autres numéros éventuels et la date d'invitation enregistrée lors du partage. Les contacts sont liés à votre compte et restent affichés après fermeture de l'application ou reconnexion. Ils ne sont pas ajoutés à votre profil public et ne sont pas consultables par les autres membres.",
        "G. Rediffusions LIVE",
        "Lorsque l'enregistrement du direct est activé, PANU enregistre sur l'appareil du créateur la vidéo et le son du direct, y compris les invités présents à l'écran ou audibles. À la fin du direct, le fichier est envoyé dans le stockage privé de Lovable Cloud ; PANU enregistre son lien interne, le créateur, le titre, la durée et son association au direct, puis le publie dans le fil comme une vidéo portant le badge « Rediffusion LIVE ».",
        "L'enregistrement est limité à 200 Mo, soit environ 28 minutes. Seule la partie effectivement enregistrée et envoyée peut être publiée ; une fermeture de l'application avant la fin de l'envoi peut empêcher la sauvegarde. Le créateur peut désactiver l'enregistrement avant de lancer le direct et doit informer ses invités de l'enregistrement et de la rediffusion.",
      ],
    },
    {
      title: "Article 3 – Finalités du traitement",
      blocks: [
        "Les données sont utilisées pour :",
        {
          ul: [
            "Créer et gérer les comptes.",
            "Permettre les publications et interactions.",
            "Faire fonctionner la messagerie et les lives.",
            "Personnaliser l'expérience utilisateur.",
            "Assurer la sécurité des comptes.",
            "Prévenir les fraudes et les abus.",
            "Fournir les fonctionnalités d'intelligence artificielle.",
            "Gérer les abonnements et les paiements.",
            "Répondre aux demandes d'assistance.",
            "Améliorer les performances et la qualité de PANU.",
            "Conserver votre répertoire importé pour éviter de le réimporter, retrouver les contacts déjà inscrits qui autorisent cette découverte et permettre de leur écrire ou de les appeler sur PANU par Internet.",
            "Vous permettre de partager un lien d'invitation avec un contact non inscrit et de retrouver la date de ce partage. Cette date ne prouve ni la réception de l'invitation ni l'inscription du destinataire.",
            "Permettre de revoir et partager un direct terminé, sous forme de rediffusion, selon les règles de visibilité des publications du créateur.",
          ],
        },
      ],
    },
    {
      title: "Article 4 – Intelligence artificielle et prestataires techniques",
      blocks: [
        "Certaines fonctionnalités de PANU peuvent utiliser des services externes d'intelligence artificielle, notamment des fournisseurs de génération d'images, de vidéos, de voix et de traitement du langage.",
        "Selon la fonctionnalité utilisée, certains contenus ou certaines informations peuvent être transmis à ces prestataires pour exécuter la demande de l'utilisateur.",
        "Les prestataires actuellement reliés au Studio IA sont : OpenAI, Google Gemini, OpenRouter (texte), fal.ai, Stability AI, PixVerse (images et vidéos) et ElevenLabs (voix et audio). Seul le contenu nécessaire à la demande (texte, image ou fichier choisi par l'utilisateur) leur est transmis, depuis les serveurs de PANU.",
        "Les directs et les appels audio/vidéo par Internet transitent par LiveKit, qui reçoit les flux audio et vidéo ainsi que les identifiants de salle et de participants nécessaires à leur transmission. L'enregistrement des rediffusions se fait sur l'appareil du créateur, puis le fichier est conservé par Lovable Cloud ; aucun enregistrement serveur LiveKit n'est utilisé pour cette fonctionnalité.",
        "Pour la modération, PANU transmet à OpenAI les textes et images nécessaires à l'analyse des publications, commentaires, stories, profils et messages de direct. Les vidéos sont représentées par leur texte et leur couverture, pas par leur fichier complet. Les conversations privées et le répertoire importé ne sont pas envoyés à ce service de modération. Les résultats utiles au réexamen humain sont conservés par PANU.",
        "Les notifications autorisées passent par Google Firebase Cloud Messaging : Google reçoit un identifiant de notification de l'appareil et les informations nécessaires à l'alerte (type, nom, photo éventuelle, lien et aperçu du message si ce réglage est activé). PANU conserve l'inscription de l'appareil et les états de livraison. Les sessions de connexion sont gérées par Lovable Cloud ; des informations de session sont conservées sur votre appareil pour vous garder connecté.",
        "Le site charge ses polices auprès de Google Fonts. Votre navigateur contacte Google pour les obtenir et lui transmet les informations techniques de la requête, notamment votre adresse IP.",
        "ETS GREEN MATIA doit encadrer ces traitements par des mesures contractuelles et techniques appropriées.",
        "Les données personnelles ne doivent pas être transmises à un prestataire pour une finalité incompatible avec celle annoncée à l'utilisateur.",
      ],
    },
    {
      title: "Article 5 – Partage des données",
      blocks: [
        "Les données peuvent être communiquées :",
        {
          ul: [
            "Aux prestataires techniques nécessaires au fonctionnement de PANU.",
            "Aux prestataires de paiement, lorsque l'utilisateur réalise une transaction.",
            "Aux autorités compétentes lorsque la loi l'exige.",
            "Aux personnes concernées par une interaction, selon les paramètres de confidentialité choisis par l'utilisateur.",
          ],
        },
        "ETS GREEN MATIA ne vend pas les données personnelles des utilisateurs à des tiers à des fins commerciales.",
        "L'importation du répertoire n'envoie pas automatiquement d'invitation. Quand vous choisissez « Inviter sur PANU », le lien et le texte sont transmis à l'application de partage choisie, ou à WhatsApp avec le numéro du destinataire si ce moyen est utilisé. Leur traitement relève aussi de la politique de ce service.",
        "Une rediffusion suit votre réglage de visibilité des nouvelles publications : publique, réservée aux abonnés ou privée ; sans réglage, elle est publique. Le stockage privé du fichier ne signifie donc pas que la publication est privée : PANU donne accès à la vidéo aux personnes autorisées à voir la publication.",
      ],
    },
    {
      title: "Article 6 – Hébergement et transferts internationaux",
      blocks: [
        "Les données peuvent être hébergées ou traitées par des prestataires techniques situés dans différents pays.",
        "Ces traitements et transferts doivent respecter les exigences légales applicables en matière de protection des données personnelles, notamment les règles congolaises relatives à la localisation et au transfert des données.",
        "Comptes, base de données et fichiers (photos, vidéos, créations IA, contacts importés et rediffusions LIVE) : Lovable Cloud.",
        "Site et application : servis par Lovable via le réseau Cloudflare. Directs et appels par Internet : LiveKit.",
        "Les fichiers sont stockés dans des espaces privés ; ils ne sont accessibles que par des liens temporaires signés.",
        "Statistiques de visite du site",
        "Lovable collecte ces données pour nous. Ses statistiques n'utilisent aucun cookie, ne stockent rien sur l'appareil du visiteur, ne conservent pas les adresses IP et n'identifient pas les visiteurs.",
        { link: { text: "La politique de confidentialité de Lovable explique comment ces données sont traitées.", href: "https://lovable.dev/privacy" } },
        "Ces statistiques enregistrent les pages visitées, la provenance des visiteurs, leur pays, leur navigateur, leur système d'exploitation, leur type d'appareil, le temps passé, la vitesse de chargement, les erreurs ainsi que les clics sur les boutons et liens. Nous enregistrons les clics et autres actions pour chaque visiteur, sauf si son navigateur transmet un signal Global Privacy Control.",
        "Nous comptons les statistiques de base pour chaque visiteur : pages visitées, temps passé sur les pages, vitesse de chargement et erreurs. Cela n'utilise aucun cookie et ne permet pas de vous identifier.",
        "Notre hébergeur dépose un seul cookie strictement nécessaire. Il garantit que chaque page chargée provient de la même version du site. Il ne contient aucune information vous concernant et expire dans un délai de 7 jours.",
      ],
    },
    {
      title: "Article 7 – Conservation, sauvegardes, restauration et suppression des données",
      blocks: [
        "Les données sont conservées pendant la durée nécessaire aux finalités pour lesquelles elles ont été collectées.",
        "Conservation des données actives : les publications, vidéos, fichiers et données enregistrés dans votre espace sont conservés pour assurer le fonctionnement de votre compte et l'accès à vos contenus, jusqu'à leur suppression par vous-même ou leur retrait légitime. Cette conservation ne constitue pas une garantie de disponibilité ininterrompue ni de récupération de tout fichier perdu.",
        "Durées appliquées :",
        {
          ul: [
            "Données de compte : jusqu'à la suppression du compte. La suppression depuis l'application efface le profil, les publications, commentaires, J'aime, stories, créations IA, crédits, paramètres, clés d'accès (passkeys), consentements et notifications, ainsi que les fichiers déposés.",
            "Signalements effectués par d'autres utilisateurs au sujet d'un compte supprimé : conservés pour la modération, sans lien vers ce compte.",
            "Contenus publiés : jusqu'à leur suppression par l'utilisateur ou leur retrait légitime.",
            "Contacts importés et dates d'invitation : jusqu'à leur effacement depuis Communication → Contacts ou jusqu'à la suppression effective du compte. Aucun délai d'expiration automatique n'est appliqué. Fermer PANU, se déconnecter ou retirer l'autorisation de lire le répertoire n'efface pas les contacts déjà sauvegardés.",
            "Rediffusions LIVE : conservées comme les autres vidéos publiées, jusqu'à leur suppression par le créateur ou leur retrait légitime. Aucun délai d'expiration automatique n'est appliqué ; la limite d'environ 28 minutes concerne la durée enregistrée, pas la durée de conservation.",
            "Statistiques de visite Lovable : données détaillées conservées 90 jours et résumés quotidiens conservés un an.",
            "Documents de vérification d'identité et selfie : conservés dans un espace sécurisé pendant l'examen de la demande. PANU demande leur effacement lors de l'annulation de la demande ou après une décision de certification, de refus ou de révocation. Ces fichiers ne font pas l'objet d'une conservation permanente. Les informations de demande et de décision sont distinctes des fichiers ; leur durée de conservation reste à préciser par ETS GREEN MATIA selon les finalités et obligations applicables.",
            "Clés d'accès (passkeys) : PANU conserve une clé publique et les informations techniques nécessaires à la connexion, jamais votre empreinte digitale ni vos données biométriques. La vérification par empreinte, visage ou code est effectuée par votre appareil. Les clés d'accès sont effacées lors de la suppression effective du compte.",
            "Journaux techniques et de sécurité : gérés distinctement des sauvegardes de la base de données, pour la sécurité, la traçabilité et la prévention des fraudes. Leur durée précise de conservation reste à confirmer par ETS GREEN MATIA ; le délai d'environ 14 jours des sauvegardes ne s'applique pas automatiquement à ces journaux.",
            "Données de transaction : pendant les délais légaux de conservation applicables.",
          ],
        },
        "Sauvegardes techniques de la base de données : Lovable Cloud prévoit une sauvegarde quotidienne de la structure et des données, avec une conservation jusqu'à environ 14 jours. Ce délai décrit la conservation des instantanés, et non une fenêtre garantie de récupération de 14 jours à compter de chaque suppression. Les sauvegardes effectivement disponibles et leurs dates doivent être vérifiées au moment d'une demande.",
        "Restauration : vous pouvez adresser une demande à ETS GREEN MATIA, qui en examine la faisabilité sans garantir la récupération. Les sauvegardes quotidiennes restaurent toute la base de données du même projet, structure et données comprises ; elles ne proposent pas de restauration individuelle d'un contenu, d'un dossier ou d'un compte. Une restauration remplace l'état actuel, rend temporairement la base indisponible et fait perdre les données créées ou modifiées après l'instantané. Une exportation préalable permet de préserver l'état actuel de la base ; les fichiers stockés doivent être sauvegardés séparément.",
        "Suppression et expiration des sauvegardes : un élément supprimé est retiré de l'espace actif selon la fonction utilisée. Une copie antérieure peut subsister dans les instantanés encore disponibles jusqu'à leur expiration. PANU ne garantit pas une purge définitive exactement 14 jours après la suppression, ni une récupération pendant toute cette période. Toute évolution du délai sera précisée dans la politique après confirmation des possibilités du prestataire.",
        "Lors d'une restauration, le respect des demandes de suppression doit être vérifié avant de remettre les données concernées à disposition. PANU ne présente pas ce contrôle comme une protection automatique déjà opérationnelle contre la réapparition de données supprimées.",
        "Fichiers multimédias et rediffusions LIVE : les fichiers des espaces de stockage ne sont pas inclus dans les sauvegardes quotidiennes de la base de données et ne sont pas récupérés par leur restauration. Une vidéo supprimée peut donc ne pas être récupérable. Une interruption du direct ou la fermeture de PANU avant la fin de l'envoi peut également empêcher sa sauvegarde. La limite de 200 Mo, soit environ 28 minutes, concerne l'enregistrement depuis l'appareil du créateur et non la durée de conservation.",
      ],
    },
    {
      title: "Article 8 – Droits des utilisateurs",
      blocks: [
        "Sous réserve des conditions prévues par la loi, les utilisateurs peuvent demander :",
        {
          ul: [
            "L'accès à leurs données.",
            "La rectification de leurs informations.",
            "La suppression des données lorsque cela est légalement possible.",
            "L'opposition à certains traitements.",
            "La limitation de certains traitements.",
            "Des informations sur l'utilisation de leurs données.",
          ],
        },
        "Les demandes peuvent être adressées à :",
        "etsgreenmatia@gmail.com",
        "Supprimer son compte : Paramètres → Compte → Supprimer mon compte dans l'application, ou demande en ligne sans connexion sur https://panu.site/suppression-compte",
        "Effacer le répertoire sauvegardé : ouvrez Communication → Contacts et choisissez « Effacer mes contacts enregistrés ». Cela supprime de votre compte PANU les noms, numéros et dates d'invitation enregistrés, sans modifier le répertoire de votre téléphone ni supprimer vos conversations. Vous pourrez importer à nouveau vos contacts si vous le souhaitez.",
        "Supprimer une rediffusion : le créateur peut utiliser « Supprimer la rediffusion » sur l'écran affiché après le direct ; PANU supprime la publication et demande l'effacement du fichier stocké. Il peut aussi supprimer sa publication depuis les commandes habituelles de ses contenus. La suppression du compte entraîne également la suppression des contenus associés ; les comptes comportant des demandes de retrait nécessitent une demande auprès de PANU plutôt qu'une suppression automatique.",
        "La suppression d'une rediffusion sur PANU n'efface pas les copies déjà téléchargées ou enregistrées par d'autres personnes, ni une copie conservée sur votre appareil. Son fichier n'est pas inclus dans les sauvegardes quotidiennes de la base de données ; une ancienne référence au contenu peut subsister dans un instantané selon les limites expliquées à l'article 7.",
      ],
    },
    {
      title: "Article 9 – Sécurité",
      blocks: [
        "ETS GREEN MATIA met en œuvre des mesures techniques et organisationnelles destinées à protéger les informations contre les accès non autorisés, les pertes, les modifications et les divulgations illicites.",
      ],
    },
    {
      title: "Article 10 – Contact",
      blocks: [
        "Pour toute question relative à la confidentialité :",
        "ETS GREEN MATIA",
        "Emmanuel MATIA MBUNDU",
        "E-mail : etsgreenmatia@gmail.com",
        "Mbuji-Mayi, Kasaï-Oriental, RDC.",
      ],
    },
  ],
};

const COOKIES: LegalDocument = {
  id: "cookies",
  number: 3,
  title: "Politique relative aux cookies et technologies similaires",
  shortTitle: "Politique cookies",
  path: "/cookies",
  description: "Les cookies et technologies similaires utilisés par PANU et la gestion de vos préférences.",
  articles: [
    {
      title: "Article 1 – Définition",
      blocks: [
        "Les cookies et technologies similaires sont des mécanismes permettant de mémoriser certaines informations relatives à la navigation et à l'utilisation d'un service numérique.",
      ],
    },
    {
      title: "Article 2 – Utilisation sur PANU",
      blocks: [
        "PANU peut utiliser ces technologies pour :",
        {
          ul: [
            "Maintenir la session de connexion.",
            "Sécuriser les comptes.",
            "Mémoriser certaines préférences.",
            "Améliorer les performances.",
            "Comprendre l'utilisation générale de la plateforme.",
          ],
        },
      ],
    },
    {
      title: "Article 3 – Catégories",
      blocks: [
        "Cookies essentiels : nécessaires à la sécurité, à l'authentification et au fonctionnement du service.",
        "Cookies de préférence : permettent de mémoriser certains paramètres.",
        "Cookies analytiques : permettent d'étudier les performances et l'utilisation de PANU, lorsqu'ils sont activés.",
        "Cookies publicitaires : peuvent être utilisés pour mesurer ou personnaliser la publicité, uniquement si cette fonctionnalité est mise en place et conformément aux règles applicables.",
      ],
    },
    {
      title: "Article 4 – Consentement",
      blocks: [
        "Lorsque la loi l'exige, PANU demande le consentement de l'utilisateur avant d'utiliser les cookies non essentiels.",
        "L'utilisateur doit pouvoir modifier ses préférences et retirer son consentement.",
      ],
    },
    {
      title: "Article 5 – Gestion",
      blocks: [
        "L'utilisateur peut également gérer certains cookies depuis les paramètres de son navigateur.",
        "La désactivation de certains cookies essentiels peut empêcher le fonctionnement normal de certaines fonctionnalités.",
      ],
    },
    { title: "Article 6 – Contact", blocks: ["Pour toute question :", "etsgreenmatia@gmail.com"] },
  ],
};

const COMMUNAUTE: LegalDocument = {
  id: "communaute",
  number: 4,
  title: "Règles communautaires et politique de modération",
  shortTitle: "Règles communautaires",
  path: "/regles-communaute",
  description: "Les règles de la communauté PANU, les contenus interdits, le signalement et les sanctions.",
  articles: [
    {
      title: "Article 1 – Notre vision",
      blocks: [
        "PANU souhaite créer un environnement numérique respectueux, créatif, sécurisé et favorable à l'expression des talents, notamment africains.",
        "Chaque utilisateur doit contribuer à maintenir une communauté saine.",
      ],
    },
    {
      title: "Article 2 – Contenus interdits",
      blocks: [
        "Il est interdit de publier ou de diffuser :",
        {
          ol: [
            "Des contenus faisant la promotion de la violence ou du terrorisme.",
            "Des menaces et appels à la haine.",
            "Du harcèlement et de l'intimidation.",
            "Des contenus sexuels illégaux ou des contenus exploitant des mineurs.",
            "Des images ou vidéos intimes diffusées sans autorisation.",
            "Des escroqueries et tentatives de fraude.",
            "Des usurpations d'identité.",
            "Des contenus portant atteinte aux droits d'auteur.",
            "Des informations personnelles d'autrui publiées sans autorisation.",
            "Des contenus manifestement illégaux ou dangereux.",
          ],
        },
        "La désinformation frauduleuse et les manipulations visant à porter préjudice à autrui peuvent également faire l'objet de mesures de modération.",
      ],
    },
    {
      title: "Article 3 – Respect des utilisateurs",
      blocks: [
        "Les utilisateurs doivent respecter les autres membres, indépendamment de leur origine, nationalité, situation sociale ou opinion.",
        "Les insultes répétées, menaces, discriminations et comportements abusifs peuvent entraîner des sanctions.",
      ],
    },
    {
      title: "Article 4 – Protection des mineurs",
      blocks: [
        "Les contenus dangereux ou inappropriés pour les mineurs sont interdits.",
        "Les mesures d'âge, de contrôle parental et de protection des mineurs doivent être appliquées selon les exigences légales et les fonctionnalités effectivement disponibles sur PANU.",
      ],
    },
    {
      title: "Article 5 – Signalement",
      blocks: [
        "Chaque utilisateur doit pouvoir signaler un contenu, un profil, un commentaire ou un comportement abusif.",
        "Le signalement doit permettre de préciser le motif de la plainte.",
        "Les signalements sont examinés selon leur gravité et les moyens de modération disponibles.",
      ],
    },
    {
      title: "Article 6 – Sanctions",
      blocks: [
        "Selon la gravité de la violation, PANU peut :",
        {
          ul: [
            "Retirer le contenu.",
            "Limiter sa visibilité.",
            "Suspendre certaines fonctions.",
            "Envoyer un avertissement.",
            "Suspendre temporairement le compte.",
            "Fermer définitivement le compte dans les cas graves.",
          ],
        },
      ],
    },
    {
      title: "Article 7 – Contestation",
      blocks: [
        "L'utilisateur concerné peut demander le réexamen d'une décision de modération par le canal d'assistance disponible.",
      ],
    },
    {
      title: "Article 8 – Responsabilité des créateurs",
      blocks: [
        "Les créateurs restent responsables des contenus qu'ils publient et des droits qu'ils détiennent sur ces contenus.",
        "Les créateurs ne doivent pas utiliser PANU pour escroquer les autres utilisateurs ou leur proposer des activités illégales.",
      ],
    },
    { title: "Article 9 – Contact", blocks: ["Pour signaler un abus ou demander une assistance :", "etsgreenmatia@gmail.com"] },
  ],
};

const ABONNEMENTS: LegalDocument = {
  id: "abonnements",
  number: 5,
  title: "Conditions d'abonnement, de paiement et de monétisation",
  shortTitle: "Conditions d'abonnement",
  path: "/conditions-abonnement",
  description: "Les conditions des formules Free, Premium et Pro, des paiements et de la monétisation sur PANU.",
  articles: [
    {
      title: "Article 1 – Présentation",
      blocks: [
        "PANU peut proposer plusieurs niveaux d'accès aux fonctionnalités :",
        { ul: ["Free.", "Premium.", "Pro."] },
        "Les fonctionnalités disponibles dans chaque formule sont présentées dans l'application avant toute souscription.",
      ],
    },
    {
      title: "Article 2 – Formule Free",
      blocks: [
        "La formule Free permet d'accéder aux fonctionnalités gratuites de PANU, dans les limites éventuellement indiquées dans l'application.",
      ],
    },
    {
      title: "Article 3 – Formule Premium",
      blocks: [
        "La formule Premium peut donner accès à des fonctionnalités supplémentaires, notamment certaines capacités avancées de création, de publication ou d'utilisation du Studio IA.",
        "Les avantages exacts sont affichés avant l'achat.",
      ],
    },
    {
      title: "Article 4 – Formule Pro",
      blocks: [
        "La formule Pro peut proposer des outils supplémentaires destinés aux créateurs, entrepreneurs et utilisateurs ayant des besoins avancés.",
        "Les avantages exacts doivent être détaillés dans l'application.",
      ],
    },
    {
      title: "Article 5 – Prix et facturation",
      blocks: [
        "Avant chaque souscription, PANU doit afficher clairement :",
        {
          ul: [
            "Le prix.",
            "La devise.",
            "La durée de l'abonnement.",
            "La fréquence de facturation.",
            "Les éventuelles taxes.",
            "Les conditions de renouvellement.",
            "Les modalités de résiliation.",
          ],
        },
        "Aucun montant ne doit être prélevé sans autorisation valable de l'utilisateur.",
      ],
    },
    {
      title: "Article 6 – Renouvellement et résiliation",
      blocks: [
        "Lorsque les abonnements sont renouvelés automatiquement, cette information doit être clairement affichée avant l'achat.",
        "L'utilisateur doit pouvoir connaître les étapes de résiliation et la date de fin de son accès payant.",
      ],
    },
    {
      title: "Article 7 – Remboursements",
      blocks: [
        "Les demandes de remboursement sont examinées conformément aux conditions du prestataire de paiement, aux règles de la boutique d'applications concernée et aux dispositions légales applicables.",
        "Les droits impératifs des consommateurs restent applicables.",
      ],
    },
    {
      title: "Article 8 – Cadeaux virtuels et revenus des créateurs",
      blocks: [
        "Si PANU active un système de cadeaux virtuels ou de rémunération des créateurs, l'application doit présenter les règles correspondantes.",
        "Ces règles doivent préciser :",
        {
          ul: [
            "Le prix des crédits ou cadeaux.",
            "La valeur attribuée aux créateurs.",
            "Les commissions éventuelles.",
            "Les seuils de retrait.",
            "Les méthodes de paiement disponibles.",
            "Les délais de traitement.",
            "Les conditions de vérification d'identité, si nécessaires.",
          ],
        },
        "Les cadeaux virtuels ne doivent pas être présentés comme de l'argent retirable lorsqu'ils ne le sont pas.",
      ],
    },
    {
      title: "Article 9 – Sécurité des paiements",
      blocks: [
        "Les paiements sont traités par les prestataires de paiement effectivement intégrés à PANU.",
        "Les informations bancaires sensibles doivent être protégées et ne doivent pas être exposées dans l'application.",
      ],
    },
    {
      title: "Article 10 – Assistance",
      blocks: [
        "Toute question concernant un abonnement, un paiement ou une transaction peut être adressée à :",
        "etsgreenmatia@gmail.com",
      ],
    },
  ],
};

const IA: LegalDocument = {
  id: "ia",
  number: 6,
  title: "Politique d'utilisation de l'intelligence artificielle",
  shortTitle: "Politique IA",
  path: "/politique-ia",
  description: "Les règles d'utilisation du Studio IA de PANU et la responsabilité des utilisateurs.",
  articles: [
    {
      title: "Article 1 – Présentation du Studio IA",
      blocks: [
        "Le Studio IA de PANU propose ou pourra proposer des outils permettant de créer, transformer et améliorer des contenus à l'aide de technologies d'intelligence artificielle.",
        "Ces outils peuvent notamment concerner :",
        {
          ul: [
            "La génération d'images.",
            "La génération de vidéos.",
            "La création de sons et de voix.",
            "L'assistance à la rédaction.",
            "L'analyse de photos.",
            "L'assistance conversationnelle.",
            "La modification et l'amélioration de contenus.",
          ],
        },
      ],
    },
    {
      title: "Article 2 – Responsabilité de l'utilisateur",
      blocks: [
        "L'utilisateur reste responsable de ses demandes et de l'utilisation des résultats générés par l'intelligence artificielle.",
        "Il s'engage à ne pas demander la création de contenus destinés à :",
        {
          ul: [
            "Usurper l'identité d'une personne.",
            "Fabriquer des preuves ou documents frauduleux.",
            "Harceler ou menacer une personne.",
            "Exploiter sexuellement des mineurs.",
            "Diffuser des images intimes sans consentement.",
            "Faciliter une activité criminelle.",
            "Porter atteinte aux droits d'autrui.",
          ],
        },
      ],
    },
    {
      title: "Article 3 – Contenus générés",
      blocks: [
        "Les contenus générés par IA peuvent comporter des erreurs, des imperfections ou des informations inexactes.",
        "Ils ne constituent pas nécessairement des informations vérifiées.",
        "L'utilisateur doit vérifier les résultats avant leur publication ou leur utilisation professionnelle.",
      ],
    },
    {
      title: "Article 4 – Protection des images et des voix",
      blocks: [
        "Il est interdit d'utiliser les outils IA pour reproduire la voix, l'image ou l'identité d'une personne d'une manière trompeuse, abusive ou non autorisée.",
        "L'utilisateur doit disposer des autorisations nécessaires lorsqu'il utilise l'image ou la voix d'une autre personne.",
      ],
    },
    {
      title: "Article 5 – Traitement des demandes IA",
      blocks: [
        "Certaines demandes peuvent être transmises à des fournisseurs externes afin de générer les résultats demandés.",
        "Les informations relatives aux prestataires et aux transferts de données sont présentées dans la politique de confidentialité.",
        "Les utilisateurs doivent éviter de transmettre des informations sensibles qui ne sont pas nécessaires à leur demande.",
      ],
    },
    {
      title: "Article 6 – Disponibilité et limites",
      blocks: [
        "Les outils d'intelligence artificielle peuvent connaître des limitations techniques, des restrictions d'utilisation ou des interruptions.",
        "Les résultats générés ne sont pas garantis comme étant uniques, exacts ou exempts de droits appartenant à des tiers.",
      ],
    },
    {
      title: "Article 7 – Utilisation commerciale",
      blocks: [
        "L'utilisation commerciale des contenus générés dépend des conditions des fournisseurs technologiques concernés et des droits applicables.",
        "PANU ne garantit pas automatiquement que chaque contenu généré puisse être utilisé commercialement sans restriction.",
      ],
    },
    {
      title: "Article 8 – Modération IA",
      blocks: [
        "PANU peut appliquer des mécanismes de contrôle afin de détecter et limiter les demandes ou contenus contraires aux règles de la plateforme.",
        "Une décision automatisée importante doit pouvoir faire l'objet d'un examen humain lorsque cela est requis par les règles applicables.",
      ],
    },
    {
      title: "Article 9 – Évolution du Studio IA",
      blocks: [
        "Les modèles, outils et fournisseurs peuvent évoluer.",
        "PANU informera les utilisateurs des modifications importantes concernant l'utilisation de leurs données et les fonctionnalités proposées.",
      ],
    },
    { title: "Article 10 – Contact", blocks: ["Pour toute question relative au Studio IA :", "etsgreenmatia@gmail.com"] },
  ],
};

export const LEGAL_DOCUMENTS: LegalDocument[] = [CGU, CONFIDENTIALITE, COOKIES, COMMUNAUTE, ABONNEMENTS, IA];

/** Dispositions finales communes aux six documents, affichées à la fin de chacun. */
export const LEGAL_FINAL_PROVISIONS: LegalArticle = {
  title: "Dispositions finales communes",
  blocks: [
    "Les six documents sont complémentaires et doivent être consultés ensemble.",
    "Ils sont établis pour la plateforme PANU, exploitée par ETS GREEN MATIA, sous la responsabilité d'Emmanuel MATIA MBUNDU.",
    "Toute disposition contraire à une règle impérative applicable est sans effet dans la mesure de cette contradiction.",
    "ETS GREEN MATIA",
    "Responsable : Emmanuel MATIA MBUNDU",
    "Plateforme : PANU",
    "E-mail : etsgreenmatia@gmail.com",
    "République démocratique du Congo",
    "Fin du projet de documents juridiques – Version 1.0.",
  ],
};

export function legalDocument(id: LegalDocumentId): LegalDocument {
  return LEGAL_DOCUMENTS.find((d) => d.id === id)!;
}

/** Politique autonome de l'éditeur ; ne change pas les documents du consentement. */
export const CHILD_SAFETY_POLICY = {
  title: "Sécurité et protection des enfants",
  description: "Politique de PANU contre l'exploitation et les abus sexuels sur les enfants : interdictions, signalement, retrait et coopération avec les autorités.",
  effectiveDate: "12 décembre 2026",
  articles: [
    {
      title: "1. Tolérance zéro",
      blocks: [
        "PANU, exploitée par ETS GREEN MATIA, applique une politique de tolérance zéro contre l'exploitation et les abus sexuels sur les enfants. Un enfant désigne toute personne de moins de 18 ans. La protection des enfants est une priorité de nos règles communautaires.",
        "Cette politique concerne les publications, photos, vidéos, stories, directs, commentaires, messages, profils et contenus créés ou partagés à l'aide de l'intelligence artificielle.",
      ],
    },
    {
      title: "2. Contenus et comportements interdits",
      blocks: [
        "Sont strictement interdits :",
        "Tout contenu pédocriminel ou représentant des abus sexuels sur des enfants (CSAM), y compris les contenus générés ou modifiés par intelligence artificielle.",
        "La création, la publication, le partage, la sollicitation, la vente ou la promotion de contenus d'exploitation sexuelle d'enfants, ainsi que les liens donnant accès à ces contenus.",
        "La sexualisation des enfants, les sollicitations sexuelles, la mise en confiance à des fins d'abus (grooming), le chantage sexuel et les menaces visant un enfant.",
        "Le recrutement, la traite ou toute incitation facilitant l'exploitation ou les abus sexuels sur des enfants.",
        "Aucune justification artistique, humoristique ou prétendument consentie ne rend ces contenus ou comportements acceptables sur PANU.",
      ],
    },
    {
      title: "3. Signaler un danger",
      blocks: [
        "Pour une publication dangereuse, utilisez la commande « Signaler » déjà présente sur PANU, choisissez le motif approprié et précisez dans les détails qu'il s'agit d'un risque pour un enfant. Indiquez le lien ou le nom du compte concerné et les informations utiles à l'examen.",
        "Pour un autre contenu ou comportement dangereux, ou si vous ne pouvez pas utiliser cette commande, contactez ETS GREEN MATIA à l'adresse officielle indiquée sur cette page. Cette adresse est le contact général de PANU ; elle n'est pas présentée comme une boîte dédiée à la sécurité des enfants.",
        "Ne téléchargez pas, ne repartagez pas et ne joignez pas de contenus pédocriminels à un e-mail. Signalez leur emplacement sans les reproduire. Évitez de divulguer publiquement l'identité ou les informations personnelles d'un enfant.",
        "Si un enfant est en danger immédiat, contactez directement les services d'urgence ou les autorités compétentes de votre pays. Un signalement à PANU ne remplace pas une intervention d'urgence.",
      ],
    },
    {
      title: "4. Traitement et suppression",
      blocks: [
        "PANU s'engage à examiner en priorité les signalements faisant état d'exploitation ou d'abus sexuels sur des enfants, à évaluer les contenus et comportements concernés et à prendre les mesures appropriées à leur gravité.",
        "Lorsqu'un contenu interdit est identifié, PANU s'engage à le retirer ou à en bloquer l'accès et à appliquer les sanctions appropriées, pouvant aller jusqu'à la suspension ou la fermeture du compte responsable. Aucun délai garanti ni suppression automatique n'est annoncé par cette politique.",
        "Les informations nécessaires à l'examen ou à une demande légale peuvent être préservées et communiquées dans les limites de la loi, sans remettre le contenu interdit à disposition du public. Les demandes de réexamen passent par le contact officiel de PANU.",
      ],
    },
    {
      title: "5. Engagements et coopération avec les autorités",
      blocks: [
        "PANU s'engage à faire respecter ces interdictions, à traiter les alertes relatives aux enfants avec diligence et à faire évoluer ses pratiques de protection en fonction des risques et des obligations applicables.",
        "PANU s'engage à signaler les cas d'exploitation et d'abus sexuels sur des enfants aux autorités ou organismes compétents lorsque la loi l'exige et à coopérer avec leurs demandes légales, dans le respect des règles applicables et de la protection des personnes concernées.",
      ],
    },
  ],
};
