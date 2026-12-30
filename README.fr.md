<h1 align="center"><a href="https://fournarin.github.io/claymation/"><img src="gallery/title.webp" width="640" alt="claymation"></a></h1>

<p align="center"><a href="README.md">English</a> · <a href="README.zh-CN.md">简体中文</a> · <a href="README.ja.md">日本語</a> · <a href="README.ko.md">한국어</a> · <a href="README.es.md">Español</a> · <a href="README.de.md">Deutsch</a> · <b>Français</b> · <a href="README.pt-BR.md">Português</a></p>

<p align="center"><b>Un kit de pâte à modeler pour three.js et ton agent de codage.</b><br>Dessine quelque chose et ça prend vie. Décris une scène et elle devient un film.</p>

<p align="center"><a href="https://fournarin.github.io/claymation/"><img src="gallery/draw.webp" width="960" alt="Un chat en pâte à modeler rouge sur du papier. Un doigt dessine un cercle bleu à côté, qui gonfle, ouvre les yeux et se retrouve avec des jambes et des bras"></a></p>

<p align="center"><a href="https://fournarin.github.io/claymation/"><b>Dessine le tien dans le navigateur</b></a><br>Rien à installer, rien n'est envoyé, et ça marche sur téléphone : tu peux le mettre entre les mains d'un enfant. Ajoute des yeux, un chapeau ou une moustache en pâte à modeler, place ta créature dans une mare de pâte, sur une île flottante ou à côté de tes propres mots, puis garde le film ou envoie-le sous forme de lien. Ensuite <a href="https://github.com/fournarin/claymation/discussions/32">montre-nous ce que tu as obtenu</a>, même les ratés.</p>

## C'est quoi

claymation est un kit de pâte à modeler pour three.js, avec un skill qui apprend à ton agent de codage à l'utiliser. Décris une scène : l'agent la sculpte, l'éclaire, l'anime à douze poses par seconde et rend la vidéo. Chaque forme est créée en code, sans modèles téléchargés ni IA vidéo. Idéal pour les boucles de lancement, les héros de page, les cartes de vœux, les lettres de titre et les petits jeux.

```bash
npx skills add fournarin/claymation
```

Ça fonctionne dans Claude Code, Codex, Cursor et <a href="https://github.com/vercel-labs/skills">beaucoup d'autres</a>. Il te faut Node 22.20 ou plus récent, et ffmpeg pour la vidéo. Ensuite, demande quelque chose :

> Un chat en pâte à modeler endormi sur le rebord d'une fenêtre pendant que la pluie coule sur la vitre, en boucle de 6 secondes.

L'agent regarde des images fixes de son propre travail et corrige ce qui ne va pas. Si tu as installé le skill il y a un moment, `npx skills update` le rend aussi rapide.

<table>
<tr>
<td width="50%" valign="top"><img src="gallery/breakfast.webp" width="100%" alt=""></td>
<td width="50%" valign="top"><img src="gallery/balloon-hill.webp" width="100%" alt=""></td>
</tr>
<tr>
<td valign="top"><img src="gallery/pad-hop.webp" width="100%" alt=""></td>
<td valign="top"><img src="gallery/clay-letters.webp" width="100%" alt=""></td>
</tr>
</table>

## Sans agent

Modifie une scène dans le <a href="https://fournarin.github.io/claymation/playground/">playground</a> et avance image par image, ou utilise le kit depuis npm :

```bash
npm install claymation three@0.162.0
npx claymation bunny.js --mp4      # --webp, --gif, --still 0.5 --size 4k, --glb
```

Le code d'exemple complet est dans la <a href="README.md#without-an-agent">version anglaise</a>. Pour les pages web, React, Vue et Svelte, voir <a href="docs/library.md">docs/library.md</a> (en anglais).

## Limites

Ton agent réalise ses films sans navigateur ni écran, et three.js 0.162 est la dernière version qui peut le faire sur n'importe quelle machine. Sur ta propre page, les versions plus récentes marchent aussi. La pâte est sculptée sur place, donc une scène détaillée peut mettre quelques secondes avant la première image. Les mains et les visages humains sont difficiles à réussir.

## Viens aider

Une scène, un jeu, une nouvelle astuce pour le kit : lance-toi, pas besoin de demander avant, envoie simplement une pull request. Une fois fusionnée, tu apparaîtras aussi sur la photo en créature de pâte à modeler. Pour commencer petit, regarde les <a href="https://github.com/fournarin/claymation/labels/good%20first%20issue">good first issues</a> et lis <a href="CONTRIBUTING.md">CONTRIBUTING.md</a> (en anglais). Pour une question, <a href="https://github.com/fournarin/claymation/discussions">demande ici</a>.

<p align="center"><img src="gallery/people/everyone.webp" width="830" alt=""></p>

La <a href="README.md">version anglaise</a> fait référence. Si quelque chose sonne bizarre, corrige-le. <a href="LICENSE">Licence MIT</a>.
