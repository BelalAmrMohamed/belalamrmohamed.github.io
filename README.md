<p align="center">
  <a href="https://belal-amr.vercel.app/">
    <img src="public/images/thumbnail.jpg" alt="بلال عمرو — مطوّر برمجيات" width="100%">
  </a>
</p>

<h1 align="center">بلال عمرو محمد</h1>

<p align="center">
  مطوّر ويب وتطبيقات جوال متكاملة من بني سويف، مصر، وطالب ذكاء اصطناعي بجامعة المنيا الأهلية.
  <br>
  أبني منتجات رقمية من الواجهة وقاعدة البيانات إلى الذكاء الاصطناعي والنشر.
</p>

<p align="center">
  <a href="README.en.md">English</a> · العربية
</p>

<p align="center">
  <a href="https://belal-amr.vercel.app/"><img src="https://img.shields.io/website?url=https%3A%2F%2Fbelal-amr.vercel.app%2F&label=LIVE%20DEMO&style=for-the-badge" alt="الموقع المباشر"></a>
  <a href="mailto:belalamrofficial@gmail.com"><img src="https://img.shields.io/badge/Email-Contact%20me-EA4335?style=for-the-badge&logo=gmail&logoColor=white" alt="تواصل عبر البريد الإلكتروني"></a>
</p>

<p align="center">
  <img src="https://img.shields.io/badge/version-8.3.4-181717?style=for-the-badge&logo=github" alt="إصدار المشروع 8.3.4">
  <a href="LICENSE.txt"><img src="https://img.shields.io/badge/license-Custom%20terms-59636e?style=for-the-badge" alt="شروط الترخيص"></a>
  <img src="https://img.shields.io/github/stars/BelalAmrMohamed/belalamrmohamed.github.io?style=for-the-badge&logo=github" alt="نجوم GitHub">
  <img src="https://img.shields.io/github/last-commit/BelalAmrMohamed/belalamrmohamed.github.io/main?style=for-the-badge&logo=github" alt="آخر تحديث">
</p>

<p align="center">
  <img src="https://img.shields.io/badge/HTML5-E34F26?style=for-the-badge&logo=html5&logoColor=white" alt="HTML5">
  <img src="https://img.shields.io/badge/CSS3-1572B6?style=for-the-badge&logo=css3&logoColor=white" alt="CSS3">
  <img src="https://img.shields.io/badge/JavaScript-F7DF1E?style=for-the-badge&logo=javascript&logoColor=black" alt="JavaScript">
  <img src="https://img.shields.io/badge/Node.js-339933?style=for-the-badge&logo=nodedotjs&logoColor=white" alt="Node.js">
  <img src="https://img.shields.io/badge/Supabase-3FCF8E?style=for-the-badge&logo=supabase&logoColor=white" alt="Supabase">
  <img src="https://img.shields.io/badge/Vercel-000000?style=for-the-badge&logo=vercel&logoColor=white" alt="Vercel">
</p>

## نبذة عن المشروع

هذا الموقع أكثر من مجرد سيرة ذاتية: إنه معرض أعمال ثنائي اللغة، ونظام إدارة محتوى، ومنصة قابلة للتثبيت تعرض مواقع وتطبيقات ومكوّنات واجهة وتجارب ذكاء اصطناعي. صُمّم ليعرّف العملاء على ما يمكن تنفيذه، ويمنح مسؤولي التوظيف والمطوّرين صورة واضحة عن طريقة بناء المنتجات وتشغيلها.

## أبرز الإمكانات

- **مساعد ذكاء اصطناعي للموقع:** محادثة مرتبطة بمحتوى الأعمال المنشور، تعمل عبر واجهة API خلفية مع حصص استخدام يومية.
- **تكامل MCP:** خادم عام للقراءة يتيح لمساعدات الذكاء الاصطناعي استكشاف الأعمال والمكوّنات، وخادم إداري موثّق لمهام الإدارة.
- **نظام إدارة محتوى مخصص:** إدارة المشاريع والوسائط ومكوّنات الواجهة والشهادات وإعدادات الموقع وتعليمات المساعد.
- **العربية والإنجليزية:** واجهة مترجمة مع دعم اتجاه الكتابة من اليمين إلى اليسار.
- **تجربة PWA:** تطبيق ويب قابل للتثبيت، مع بيان التطبيق وخدمة عامل لتجربة أكثر مرونة عند انقطاع الاتصال.
- **SEO قابل للفهرسة:** صفحات مستقلة للأعمال المنشورة، وبيانات Open Graph وcanonical، وبيانات منظّمة وخريطة موقع.
- **تحديثات آلية:** مزامنة مجدولة لفيديوهات YouTube وإعادة بناء صفحات الأعمال بعد النشر.
- **معرض قابل للتصفّح:** مواقع وتطبيقات وأدوات وتصاميم ومكوّنات واجهة وفيديوهات.

## بنية النظام

```mermaid
flowchart LR
    V["الزائر"] --> W["واجهة الموقع الثابتة<br/>HTML · CSS · JavaScript"]
    A["المسؤول"] --> W
    M["عميل MCP"] --> API["واجهات Vercel الخلفية<br/>AI · MCP · مزامنة · نشر"]
    W --> API
    W --> DB["Supabase<br/>Postgres · Auth · Storage"]
    API --> DB
    API --> AI["موفّرو الذكاء الاصطناعي"]
    CRON["Vercel Cron"] --> API
    API --> P["صفحات الأعمال وملف Sitemap"]
```

## مشاريع مختارة

<table>
  <tr>
    <td width="50%" valign="top">
      <h3><a href="https://basmagi-quiz.vercel.app/">Basmagi Quiz</a></h3>
      منصة تعليمية للاختبارات والدروس التفاعلية، مع تسجيل دخول ولوحات تحكم وGemini وخادم MCP يساعد على إعداد مسودات اختبارات للمراجعة البشرية.
    </td>
    <td width="50%" valign="top">
      <h3><a href="https://al-seerah.vercel.app/">رحلة في السيرة · Al-Seerah</a></h3>
      تجربة تعليمية قصصية تعرض 30 محطة من السيرة النبوية على الويب وأندرويد.
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <h3><a href="https://rofoof-almasajid.vercel.app/">رفوف المساجد · Rofoof Al-Masajid</a></h3>
      فهرس مجتمعي لكتب مكتبات المساجد في مصر.
    </td>
    <td width="50%" valign="top">
      <h3><a href="https://mr-amr-mohamed.vercel.app/">أ. عمرو محمد · Mr. Amr Mohamed</a></h3>
      موقع تعريفي لمعلّم لغة إنجليزية، مع مساعد ذكاء اصطناعي ولوحة تحكم لإدارة المحتوى.
    </td>
  </tr>
</table>

## لقطات من الموقع

<p align="center">
  <a href="public/screenshots/readme-ar.png"><img src="public/screenshots/readme-ar.png" alt="الصفحة الرئيسية باللغة العربية" width="49%"></a>
  <a href="public/screenshots/readme-en.png"><img src="public/screenshots/readme-en.png" alt="الصفحة الرئيسية باللغة الإنجليزية" width="49%"></a>
</p>

## التشغيل محلياً

يتطلب تشغيل واجهات API محلياً إعداد Vercel CLI ومتغيرات البيئة اللازمة للخدمات الخلفية.

```bash
npm install
npm run vercel       # الموقع وواجهات API عبر Vercel CLI
npm run dev:static   # معاينة الواجهة الثابتة فقط
```

## أوامر المشروع

| الأمر | الوظيفة |
| --- | --- |
| `npm run build` | توليد صفحات تفاصيل الأعمال وخريطة الموقع. |
| `npm test` | تشغيل اختبارات Node.js. |
| `npm run seo:check` | فحص SEO؛ يمكن تحديد الموقع عبر `BASE_URL`. |
| `npm run map` | تحديث خريطة بنية المشروع. |

## تواصل

- **البريد الإلكتروني:** [belalamrofficial@gmail.com](mailto:belalamrofficial@gmail.com)
- **LinkedIn:** [linkedin.com/in/belalamrmohamed](https://www.linkedin.com/in/belalamrmohamed/)
- **GitHub:** [@BelalAmrMohamed](https://github.com/BelalAmrMohamed)
- **مستقل:** [ملفي على مستقل](https://mostaql.com/u/BelalAmrMohamed/portfolio)
- **Upwork:** [ملفي على Upwork](https://www.upwork.com/freelancers/~0169eeff3e0d6045d8)
- **Telegram:** [@BelalAmrMohamed](https://t.me/BelalAmrMohamed)
- **WhatsApp:** [راسلني على WhatsApp](https://wa.me/201118482193)

<p align="center">
  <a href="https://belal-amr.vercel.app/">شاهد الموقع كاملاً</a> ·
  <a href="mailto:belalamrofficial@gmail.com">لديك مشروع أو فرصة؟ تواصل معي</a>
</p>
