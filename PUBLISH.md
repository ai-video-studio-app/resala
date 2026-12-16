# نشر «رسالة» على GitHub Pages

هذا المجلد جاهز للنشر كما هو: الموقع يعمل من جذر المستودع (root)، ولا يحتوي أي مفتاح أو كلمة سر ولا ملف APK.

## الخطوات
1. أنشئ مستودعًا جديدًا على GitHub (عام) — مثلًا باسم `resala`.
2. ارفع **محتويات هذا المجلد** إلى جذر المستودع (بحيث يكون `index.html` في الجذر).
3. Settings ← Pages ← Source: `Deploy from a branch` ← Branch: `main` / folder: `/ (root)` ← Save.
4. بعد دقيقة إلى دقيقتين يصبح الرابط: `https://<اسم-حسابك>.github.io/resala/`
5. اكتب الرابط في `config.js`:
   ```js
   window.RESALA_CONFIG = { shareUrl: 'https://<اسم-حسابك>.github.io/resala/' };
   ```
   فيدخل تلقائيًا في نص «نشر على فيسبوك».

## ملاحظات
- `.nojekyll` موجود حتى لا يعالج GitHub الصفحة بـ Jekyll.
- التطبيق PWA: يعمل بلا إنترنت بعد أول فتح؛ التحديثات تصل عند تغيير `CACHE_VERSION` في `sw.js`.
- صوت الراوي المسجّل يُرفع في `assets/audio/narrator/<story-id>/<chapterNumber>.mp3` (اختياري).
- لا تُرفع ملفات `native-build` أو `.jks`/`.keystore` أو ملفات كلمات السر — وليست موجودة هنا.
