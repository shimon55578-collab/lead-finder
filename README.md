# לידים לצילום

דף אחד (`index.html`) שעוזר לצלמים למצוא לקוחות: קישורי חיפוש לפוסטים של אנשים שמחפשים צלם, ורשימות עסקים שיכולים להזמין צילום או להפנות לקוחות. בלי שרת ובלי מפתחות.

- מקור הנתונים: `data.json`, חלק מ־[Overture Maps](https://docs.overturemaps.org/attribution/). העסקים ברישיונות CDLA-Permissive-2.0, ‏Apache-2.0 ו־CC0, והיישובים © OpenStreetMap contributors ברישיון ODbL.
- עדכון הנתונים: `pip install pyarrow` ואז `python tools/update_data.py`.
- הלידים, הסטטוסים וההערות נשמרים בדפדפן בלבד.
- פרסום: GitHub Pages מהתיקייה הראשית.
- בדיקות: `node tests/app.test.js` (דורש Playwright, עם נתונים מומצאים).
- דף מכירה לפריסטים: `presets/index.html`. אפשר להוסיף לכתובת `?from=שם-הערוץ` באנגלית (למשל `?from=whatsapp`), והמקור יעבור לקישור הקנייה ב־Gumroad.
