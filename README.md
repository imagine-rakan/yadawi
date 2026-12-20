# يدوي

ارسم الحروف العربية أونلاين أو على ورقة PDF، واحصل على ملف خط TTF جاهز. كل شيء يعمل داخل المتصفح، ولا تُرفع الرسومات إلى أي خادم.

الموقع: https://imagine-rakan.github.io/yadawi/

## التعديل

الموقع المنشور هو `index.html` ومجلد `assets/`، ويُبنيان من `src/`:

    npm install
    npm run build
    npm test

يفتح `npm test` الصفحة في Chrome المثبّت على الجهاز ويجرّب التراجع والمكوّنات والحذف والنسخ المحفوظة.

`make_template.py` يولّد ورقة الرسم وخريطة الخانات، ويحتاج مولّد الورقة الموجود خارج هذا المستودع.

## مكونات خارجية

- أشكال الحروف المرجعية من خط Amiri، وخط الواجهة Alexandria: رخصة SIL Open Font License 1.1
- PDF.js من Mozilla: رخصة Apache License 2.0
