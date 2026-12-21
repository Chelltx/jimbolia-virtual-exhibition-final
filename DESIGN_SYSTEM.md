# Charte graphique — Exposition virtuelle Jimbolia

## Intention

La visite doit évoquer des archives vivantes : l’argile, la brique, les documents et la mémoire industrielle. L’interface accompagne le panorama sans le transformer en tableau de bord. Les contenus et les œuvres restent toujours prioritaires.

## Principes

1. Le panorama est la surface principale ; les panneaux sont ponctuels et peu opaques.
2. Une action = un contrôle identifiable, avec une icône simple et un libellé accessible.
3. Le terracotta signale une action ou un élément actif ; il ne doit jamais devenir une couleur de fond dominante.
4. Les mouvements indiquent une transition ou une orientation. Ils ne sont jamais décoratifs.
5. Les mêmes composants gardent leur forme, leur couleur et leur comportement sur ordinateur, tablette et téléphone.

## Tokens

| Usage | Valeur | Rôle |
| --- | --- | --- |
| Fond encre | `#141211` | Fonds des panneaux et modales |
| Charbon | `#1f1b19` | Surface secondaire |
| Papier | `#f4efe6` | Texte clair et zones documentaires |
| Terre cuite | `#d96b32` | Action principale, état actif |
| Ocre | `#f5c28a` | Accent patrimonial, titres et contours |
| Ligne douce | `rgba(245, 194, 138, 0.28)` | Séparation et contours |
| Ombre | `0 14px 34px rgba(0,0,0,.38)` | Élévation des panneaux |
| Rayon | `12px` | Panneaux et cartes |
| Cible tactile | `44px` minimum | Tous les contrôles mobiles |

## Typographie

- Interface : police système sans-serif, pour la stabilité dans les 44 langues.
- Titres de salles : 600–700, taille compacte, ocre clair.
- Titres éditoriaux : serif de secours (`Georgia`) uniquement dans les contenus longs et l’écran d’accueil, jamais dans les contrôles.
- Corps : 14–16 px, interlignage de 1,5 minimum.

## Composants

### Barre de titre

- Une seule ligne, titre traduit et tronqué avec ellipse si nécessaire.
- Fond sombre translucide, contour fin ocre, pas de hauteur excessive.
- Ne doit jamais recouvrir les contrôles latéraux.

### Contrôles de navigation

- Boutons séparés de 8 px minimum.
- Fond sombre translucide, icône claire, bord fin.
- État actif : terre cuite avec contraste blanc.
- Ordre : visite automatique, rotation, plein écran. Le menu des salles reste à gauche.

### Menu des salles

- Ordre numéroté constant dans toutes les langues.
- Icône thématique discrète, numéro et titre lisible.
- Une seule salle active, signalée par une touche terre cuite.
- Sur téléphone : feuille inférieure défilable ; sur écran large : panneau latéral compact.

### Hotspots

- Icône distincte par nature : navigation, document, photo, objet, information, vidéo.
- Forme et couleur stables : fond sombre, contour terre cuite, pictogramme blanc ou ocre.
- Mise en avant au focus : halo bref, sans déplacement de coordonnées ni animation permanente.
- Premier toucher mobile : aperçu ; second toucher : ouverture du contenu.

### Cartes et modales

- Fond sombre, titre court, bouton fermer explicite.
- Largeur limitée sur ordinateur, plein écran sur téléphone.
- L’image, le document ou l’objet est toujours la zone dominante.
- Les descriptions utilisent du papier clair sur fond encre ; aucun texte gris à faible contraste.

### Sélecteur de langue

- Affiche le nom natif de la langue, pour être compréhensible avant traduction.
- Reste flottant, mais en dehors des boutons système.
- Le changement de langue ne déplace pas les hotspots ni la caméra.

## Responsive

| Support | Priorité |
| --- | --- |
| iPhone | Une action principale visible, cibles de 44 px, modales plein écran |
| iPad | Liste de salles compacte, titres courts, contrôles espacés |
| Ordinateur | Panorama maximal, menu latéral fin, modales centrées |

## Checklist de validation

- Vérifier chaque composant en anglais, français et arabe.
- Vérifier iPhone 390×844, iPad 768×1024 et ordinateur 1440×900.
- Vérifier clavier : Tab, Entrée, Échap.
- Vérifier les modales, les hotspots et le sélecteur avec une connexion lente.
- Ne publier une évolution visuelle globale qu’après validation d’un composant de référence.
