# SmartDoc AI

**Fatma Ghribi · ENSTAB · IA avancée · Projet individuel**  
Enseignante — Amira Echtioui  
Projet 3 · Assistant intelligent d’analyse de contrats, étendu aux images et aux enregistrements audio

SmartDoc AI aide à retrouver et vérifier les informations d’un contrat. On importe un PDF, une photo ou un enregistrement, puis on consulte le texte extrait, les parties, les dates, les montants et les obligations. Une question posée à l’assistant renvoie une réponse accompagnée de passages du fichier. Le contrat de location fourni dans ce dépôt est fictif.

[Voir la démonstration vidéo (MP4, 1 min 59 s)](demo.mp4)

La capture sans son présente le contrat PDF, la fiche MQTT en image puis la transcription audio et les réponses multilingues. Les temps d’attente ont été raccourcis.

![Accueil de SmartDoc AI](screenshots/accueil.png)

## Architecture et réalisation

| Composant | Rôle |
|---|---|
| React et Vite · 5173 | Import, glisser-déposer, choix de langue audio, lecture par segment, consultation, export TXT et JSON |
| Express · 5000 | Multer reçoit un fichier en mémoire. Axios relaie le fichier et la langue à FastAPI. |
| FastAPI · 8000 | Extraction, transcription, synthèse et recherche documentaire |
| Ollama · 11434 | Qwen 2.5 3B pour la génération et nomic-embed-text pour les vecteurs |
| LangChain et Chroma | Découpage, indexation locale par document et sélection des passages |

1. **Extraire.** PyMuPDF lit chaque page. Si elle ne contient aucun texte exploitable par extraction directe, Tesseract lit son rendu en image. Pillow prépare les images pour l’OCR français et anglais.
2. **Transcrire.** Faster Whisper Small fonctionne sur CPU en INT8. Chaque segment conserve son début et sa fin. Le choix de langue concerne la voix. Le résumé reste en français et la langue des réponses du chatbot se règle séparément.
3. **Structurer.** Qwen produit un objet JSON. Au-delà de 10 000 caractères, le service résume des blocs de 6 000 caractères avec un chevauchement de 300, puis fusionne les synthèses avant l’analyse finale.
4. **Indexer.** Le texte extrait original est découpé en fragments de 1 000 caractères au maximum, avec un chevauchement de 200. Chroma conserve les vecteurs et les métadonnées de page ou de segment.
5. **Interroger.** Le chatbot utilise la génération augmentée par recherche (RAG). La recherche MMR sélectionne jusqu’à cinq extraits parmi quinze candidats pour limiter la redondance. Qwen reçoit la question et les extraits numérotés dans une seule requête. Il rédige une réponse dans la langue choisie. On peut déplier les sources pour vérifier chaque affirmation.

## Installation sous Windows

Environnement de développement utilisé — Python 3.12, Node.js 24, npm, Ollama, Tesseract 5 avec les langues fra et eng. Le chemin de Tesseract dans ai-service/main.py doit correspondre à son installation. Ouvrir PowerShell à la racine du dépôt. Le premier téléchargement des modèles nécessite Internet.

```powershell
npm --prefix frontend ci
npm --prefix backend ci
py -3.12 -m venv ai-service/venv
.\ai-service\venv\Scripts\python.exe -m pip install -r ai-service/requirements.txt
& "C:\Program Files\Tesseract-OCR\tesseract.exe" --list-langs
```

Si un dossier ne contient pas de package-lock.json, utiliser npm install à la place de npm ci pour ce dossier. Lancer l’application Ollama puis préparer les modèles.

```powershell
ollama pull qwen2.5:3b
ollama pull nomic-embed-text
.\ai-service\venv\Scripts\python.exe -c "from faster_whisper import WhisperModel; WhisperModel('small', device='cpu', compute_type='int8')"
```

## Exécution

Depuis la racine du projet, ouvrir trois terminaux et laisser chaque service actif.

**Terminal 1 · FastAPI**

```powershell
.\ai-service\venv\Scripts\python.exe -m uvicorn main:app --app-dir ai-service --host 127.0.0.1 --port 8000
```

**Terminal 2 · Express**

```powershell
node backend/server.js
```

**Terminal 3 · React**

```powershell
npm --prefix frontend run dev -- --port 5173 --strictPort
```

Ouvrir [SmartDoc AI](http://localhost:5173/). Vérifier au besoin [FastAPI](http://127.0.0.1:8000/health), [Swagger](http://127.0.0.1:8000/docs) et [Express](http://localhost:5000/api/health).

## Démonstration

### 1. Analyse du contrat

Importer [contrat_test.pdf](samples/contrat_test.pdf) et lancer l’analyse. Les cartes identifient Mohamed Ben Ali comme propriétaire et Ahmed Trabelsi comme locataire. Le contrat commence le 1er janvier 2027 pour douze mois.

![Résultat de l’analyse du PDF](screenshots/analyse.png)

<details>
<summary>Voir le résumé et le texte original</summary>

![Synthèse produite par Qwen](screenshots/resume.png)

![Texte extrait par PyMuPDF et options de copie et de téléchargement](screenshots/texte_extrait.png)

</details>

### 2. Vérifier une réponse dans le contrat

Dans **Assistant RAG**, choisir le français et poser la question de la vidéo.

> Quel est le montant du loyer mensuel, le dépôt de garantie et la date limite de paiement ?

| Élément | Réponse affichée | Texte du contrat, page 1 |
|---|---|---|
| Loyer mensuel | 800 DT | 800 DT |
| Dépôt de garantie | 1 600 DT | 1 600 DT |
| Échéance | Le 5 de chaque mois | **Avant le 5 de chaque mois** |

La réponse conserve les montants mais décale l’échéance. La source dépliée permet de retrouver la formulation exacte.

![Réponse du chatbot et page 1 du contrat](screenshots/rag.png)

Pour tester une information absente, demander l’adresse exacte du logement. Le contrat ne la précise pas.

### 3. Reconnaissance de texte sur image

Importer [la version PNG du contrat](samples/contrat_image.png) et comparer les noms et les montants au PDF. Dans l’essai illustré, les montants sont corrects mais le résultat affiche « Anmed » au lieu de « Ahmed ».

![Analyse d’une image du contrat](screenshots/ocr.png)

#### Reconnaître un support pédagogique

Sur [la fiche MQTT](samples/cours_MQTT.png), SmartDoc affiche « Cours » et retrouve le titre « Le protocole MQTT ». Les points importants conservent la distinction entre les filtres. Le symbole `+` remplace un seul niveau, tandis que `#` couvre zéro ou plusieurs niveaux. Le libellé « filtre A » apparaît sous la forme « filtre À » dans le résultat.

![Classification, points importants et résumé du cours MQTT](screenshots/cours.png)

### 4. Contrôle du total d’une facture

Importer [la facture fictive FAC-2026-042](samples/facture_test.png). SmartDoc identifie Atlas Bureau comme fournisseur et Studio Jasmin comme client. La facture du 10 décembre 2026 est payable par virement bancaire au plus tard le 25 décembre 2026.

Les trois lignes permettent de vérifier le total extrait à la main. Deux claviers à 45 DT, trois souris à 30 DT et un casque à 120 DT donnent **90 + 90 + 120 = 300 DT**.

![Analyse de la facture avec les quantités, les prix et le résumé](screenshots/facture.png)

### 5. Vérification audio

Importer un fichier MP3, WAV, M4A, OGG ou WEBM. Choisir la langue parlée ou la détection automatique. Après transcription, réécouter les segments contenant des noms, des montants et des dates. Le fichier TXT contient le texte extrait et le JSON contient l’analyse.

Lors du test en français, Whisper a produit deux segments. Le texte restitue les trois applications citées dans l’enregistrement, avec quelques erreurs de ponctuation et d’orthographe.

![Transcription du court enregistrement sur le machine learning](screenshots/audio.png)

L’interface identifie le format **Audio** et affiche deux fragments indexés. Le modèle attribue au contenu la catégorie « Document général ». Il retrouve les thèmes du machine learning et du deep learning. Le résumé généralise toutefois l’usage des réseaux de neurones, que l’enregistrement associe précisément au deep learning.

![Titre, points importants et résumé de l’enregistrement](screenshots/analyse_audio.png)

### 6. Question en français et réponse en anglais

Pour reproduire ce test, enregistrer le texte suivant et importer le fichier en sélectionnant le français.

> Aujourd’hui, nous allons parler de l’intelligence artificielle. Le machine learning permet aux ordinateurs d’apprendre à partir des données. Le deep learning utilise des réseaux de neurones artificiels. Ces technologies sont utilisées dans la reconnaissance vocale, la traduction automatique et l’analyse des images.

Dans **Assistant RAG**, choisir **English** comme langue de réponse et poser la question suivante en français.

> Quelles sont les applications de l’intelligence artificielle mentionnées dans cet enregistrement ?

L’assistant a répondu en anglais en citant les deux segments. Le **segment 2, de 12,29 s à 24,29 s**, énumère les applications. Les trois applications correspondent à l’extrait français affiché sous la réponse.

| Transcription française | Réponse en anglais |
|---|---|
| Reconnaissance vocale | Voice recognition |
| Traduction automatique | Automatic translation |
| Analyse des images | Image analysis |

![Réponse anglaise et extrait français du deuxième segment avec horodatage](screenshots/rag_audio.png)

### 7. Comparaison en arabe

Choisir **Arabe** et poser la question suivante.

> Quelle est la différence entre le machine learning et le deep learning selon cet enregistrement ?

La réponse en arabe cite les deux segments. Le premier explique que le machine learning permet d’apprendre à partir des données. Le second associe le deep learning aux réseaux de neurones artificiels. La dernière phrase de la réponse évoque aussi des données complexes et nombreuses. Cet ajout ne figure pas dans l’enregistrement.

![Comparaison en arabe et deux extraits horodatés en français](screenshots/comparaison.png)

## API locale

| Requête | Entrée | Résultat |
|---|---|---|
| GET /api/health | Aucune | État du serveur Express |
| POST /api/analyze | Formulaire multipart avec file et language (auto, fr, en ou ar) | Identifiant, texte, analyse JSON, nombre de fragments et segments audio éventuels |
| POST /api/chat | JSON avec document_id, question et language (fr, en ou ar) | Réponse et extraits avec page ou horodatage |

## Limites et perspectives

- La configuration locale de 8 Go de RAM et 4 Go de mémoire graphique a motivé le choix de modèles légers. Les erreurs dépendent aussi de la qualité des sources et du traitement.
- Sur un enregistrement en français, Whisper a transcrit 2020 au lieu de 2027. Le résumé et les réponses peuvent reprendre cette erreur. Vérifier les valeurs dans le fichier original.
- Sur un cours IoT de 55 pages, la synthèse a omis Bluetooth et la classification est restée trop générale. Les schémas des pages contenant déjà du texte peuvent échapper à l’OCR.
- Un fichier de 20 Mo maximum est accepté par analyse. Les index sont temporaires. Après redémarrage de FastAPI, réimporter le fichier. Le prototype est destiné à un usage local.
- Les améliorations envisagées comprennent la validation manuelle avant indexation, l’extraction du titre par mise en page et une évaluation comparative des modèles sur des exemples annotés.
