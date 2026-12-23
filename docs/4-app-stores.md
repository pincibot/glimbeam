# Pubblicare su App Store, Google Play e Microsoft Store

Controllato il 23 dicembre 2026. I testi sono in `store/testi.json`, le immagini in `store/images`.

| Store | Costo | Cosa serve |
|---|---|---|
| Microsoft Store | Gratis | Account Microsoft personale, documento e selfie |
| Google Play | 25 $ una volta | Account Google, documento, 12 persone che provano l'app per 14 giorni di fila (account personali nuovi) |
| App Store | 99 $ l'anno | Account Apple con verifica in due passaggi, documento |

## Prima di tutto (vale per tutti)

1. **Nome.** "Glimbeam" non risulta usato da altri giochi o app in una ricerca web del 23 dicembre 2026. I registri dei marchi e la ricerca dentro ogni store restano da controllare.
2. **Codice dell'app.** È `com.glimbeam.game`. Dopo il primo caricamento **non si può più cambiare**. Se vuoi il tuo, sostituiscilo ovunque compaia in `capacitor.config.json`, `android` e `ios` (anche il nome della cartella Java).
3. **GitHub.** Crea un repository e carica il contenuto di questa cartella, compresa `.github`. Con un repository pubblico il sito esce gratis su GitHub Pages (**Settings > Pages > Source: GitHub Actions**), ma il codice è visibile a tutti.
4. In **Settings > Secrets and variables > Actions > Variables** aggiungi `VITE_PUBLISHER` (il tuo nome o la tua azienda) e `VITE_CONTACT_EMAIL`. Compaiono nell'informativa sulla privacy, che è pubblica.
5. **Sito.** Con GitHub Pages parte da solo a ogni modifica. In alternativa usa Cloudflare: segui `1-publish.md` e metti lì gli stessi due valori. L'indirizzo dell'informativa sarà `https://IL-TUO-SITO/privacy.html`: gli store lo chiedono.

## Windows

1. Registrati su storedeveloper.microsoft.com con **Get started for free**, come sviluppatore individuale.
2. In Partner Center crea una nuova app e prenota il nome.
3. Apri pwabuilder.com, inserisci l'indirizzo del tuo sito e scegli il pacchetto **Windows**. Copia i tre valori richiesti dalla pagina **Product identity** di Partner Center.
4. Carica il file `.msixbundle`, i testi e le immagini di `store/images/*/windows`, compila la classificazione per età e invia.

Il gioco si aggiorna insieme al sito, senza nuovi invii.

## Android

1. Crea l'account su play.google.com/console.
2. Crea la chiave di firma, una volta sola, su un computer con Java:

```
keytool -genkeypair -v -keystore upload.jks -alias upload -keyalg RSA -keysize 2048 -validity 10000
base64 -w0 upload.jks > upload.txt
```

3. Conserva `upload.jks` e la password in un posto sicuro, mai nel repository. In GitHub, tra i **Secrets**, aggiungi `ANDROID_KEYSTORE_BASE64` (il contenuto di `upload.txt`) e `ANDROID_KEYSTORE_PASSWORD`.
4. In **Actions** avvia **Android app**. Scarichi un APK di prova e il file `.aab` per Google Play. Senza chiave ottieni solo l'APK.
5. Nella Play Console carica l'`.aab` in un **test chiuso** e invita più di 12 persone, così se qualcuna esce non riparti da capo. Dopo 14 giorni chiedi l'accesso alla produzione.

## iPhone e iPad

Non serve un Mac.

1. Iscriviti su developer.apple.com/programs.
2. Su developer.apple.com registra l'identificativo `com.glimbeam.game`, poi su appstoreconnect.apple.com crea la nuova app con quel codice.
3. In App Store Connect, **Users and Access > Integrations**, crea una chiave API con ruolo **Admin**. Il file `.p8` si scarica una volta sola.
4. In GitHub aggiungi la variabile `APPLE_TEAM_ID` e i secrets `ASC_KEY_ID`, `ASC_ISSUER_ID`, `ASC_KEY_P8` (tutto il testo del file).
5. In **Actions** avvia **iPhone and iPad app**. La build arriva in TestFlight: provala sul tuo iPhone prima di inviarla alla revisione.

**Attenzione:** se il repository è pubblico, chi ha un account GitHub può scaricare i file creati dalle Actions, compreso l'`.aab` firmato. Prima di aggiungere la chiave di firma, rendi privato il repository o spostane una copia privata.

## Risposte ai moduli, per questa versione

Valgono finché account, pubblicità e pagamenti restano spenti.

- Dati raccolti: **nessuno**. Pubblicità: **no**. Acquisti in-app: **no**.
- Violenza, contenuti per adulti, gioco d'azzardo, chat, contenuti degli utenti: **no**. Le monete si guadagnano giocando e non ci sono premi casuali.
- Categoria: Giochi > Puzzle. Prezzo: gratis.
- Pubblico: scegli 13 anni e oltre. Includere i bambini fa scattare regole in più.
- Unione Europea: Apple e Google chiedono se sei un "trader". Se lo sei, mostrano indirizzo e contatti nella scheda.

## Quando aggiungerai pubblicità o acquisti

Cambiano le risposte qui sopra e `public/privacy.html`, che oggi dice che il gioco non raccoglie nulla. Per i contenuti digitali gli store in genere vogliono il proprio sistema di pagamento: lascia `VITE_PAYMENTS_ENABLED=false` nelle app e aggiungi un plugin dietro `src/services/payments.ts`. Per la pubblicità serve un plugin AdMob che implementi `RewardedAds`.
