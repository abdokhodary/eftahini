# افتحيني لما... 💌

## الملفات
| الملف | فيه إيه |
|---|---|
| `data.js` | **كل الكلام والتواريخ وكلمة السر**: عدّل من هنا بس |
| `index.html` | هيكل الصفحة |
| `style.css` | الشكل والألوان والأنيميشن |
| `script.js` | التفاعل |
| `manifest.json` + `icons/` + `sw.js` | عشان يتضاف على الشاشة الرئيسية كأنه تطبيق |
| `music.mp3` | المزيكا اللي في الخلفية (حطه إنت جنب index.html) |
| `images/` | الصور: `sad.jpg`, `miss.jpg`, `upset.jpg`, `sleep.jpg`, `exam.jpg`, `laugh.jpg`, `tired.jpg`, `birthday.jpg`, `wedding.jpg`, `secret.jpg` |
| `audio/` | الفويسات: نفس الأسامي بس `.mp3` |

- عشان تجرب الظروف المقفولة: خلّي `testMode: true` في `data.js`، ورجّعها `false` قبل ما ترفع.
- لما يتحدد ميعاد الفرح: `weddingDate: "2027-05-20"`.
- عشان تصفّر الظروف اللي اتفتحت وإنت بتجرب: افتح Console في المتصفح واكتب `localStorage.clear()`.
