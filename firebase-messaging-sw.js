// Prima push obavijesti kad je aplikacija zatvorena. Poruke s "notification" dijelom SDK prikaže sam.
importScripts('https://www.gstatic.com/firebasejs/10.12.5/firebase-app-compat.js');
importScripts('https://www.gstatic.com/firebasejs/10.12.5/firebase-messaging-compat.js');
importScripts('config.js');
firebase.initializeApp(self.FIREBASE_CONFIG);
firebase.messaging();
