# CTemplates

Στατική σελίδα (vanilla HTML/CSS/JS, χωρίς build) για templates φοιτητών και ακαδημαϊκών, συμβατή με GitHub Pages.
Gallery με αναζήτηση και φίλτρα, σελίδα λεπτομερειών, προεπισκόπηση .docx στον browser (docx-preview), EL/EN διεπαφή και dark mode (οι σελίδες του εγγράφου μένουν λευκές).

## Δομή
```
index.html, template.html     σελίδες (όλα τα paths είναι σχετικά, δουλεύουν και σε project site)
assets/                       css, js, vendor (docx-preview, jszip)
templates/<id>/template.json  metadata ενός template
templates/<id>/<file>.docx    το αρχείο
data/templates.json           ΔΗΜΙΟΥΡΓΕΙΤΑΙ από το script, μην το επεξεργάζεσαι
scripts/build-index.js        έλεγχος + δημιουργία ευρετηρίου
```

## Προσθήκη template
1. Φτιάξε φάκελο `templates/<id>/` και βάλε μέσα το `.docx` και ένα `template.json`:
```json
{
  "id": "<id>",
  "file": "My_Template.docx",
  "format": "docx",
  "category": "report | thesis | proposal",
  "languages": ["el", "en"],
  "title":       { "el": "…", "en": "…" },
  "description": { "el": "…", "en": "…" },
  "tags": ["…"],
  "sections": [ { "el": "…", "en": "…" } ],
  "paper": "A4",
  "version": "1.0",
  "updated": "YYYY-MM-DD"
}
```
2. Τρέξε `node scripts/build-index.js` (ελέγχει τα JSON και ανανεώνει το `data/templates.json`).
3. Commit και push.

Νέες κατηγορίες: πρόσθεσε το όνομα στο `CATS` του script και τις μεταφράσεις/χρώμα στο `assets/js/app.js`.

## Τοπική εκτέλεση
Η προεπισκόπηση χρησιμοποιεί `fetch`, άρα χρειάζεται server (όχι άνοιγμα με διπλό κλικ):
```
python -m http.server 8000
```

## Δημοσίευση στο GitHub Pages
Settings → Pages → Deploy from a branch → `main` / root. Το `.nojekyll` υπάρχει ήδη.
