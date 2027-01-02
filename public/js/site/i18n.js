// =============================================================================
// public/js/site/i18n.js
// Bilingual EN / AR switcher with proper RTL mirroring, localStorage
// persistence, and safe restoration of original English / CMS content.
// =============================================================================

const STORAGE_KEY = 'belal_lang';
const SUPPORTED = new Set(['en', 'ar']);

export const TRANSLATIONS = {
  en: {
    'meta.title': 'Belal Amr Mohamed | Full-Stack & Mobile App Developer',
    'meta.description':
      'Belal Amr Mohamed, full-stack and mobile app developer in Egypt. Websites, Android apps and AI chat assistants for Arab and international clients.',
    'nav.brand': 'Belal.',
    'nav.work': 'Work',
    'nav.about': 'About',
    'nav.contact': 'Say Hello',
    'nav.menu': 'Menu',
    'nav.work.websites.title': 'Websites',
    'nav.work.websites.desc': 'Sites and web builds',
    'nav.work.apps.title': 'Apps & Tools',
    'nav.work.apps.desc': 'Web apps and utilities',
    'nav.work.graphics.title': 'Graphic Designs',
    'nav.work.graphics.desc': 'Branding and visual cases',
    'nav.work.components.title': 'UI Components',
    'nav.work.components.desc': 'Previews with source',
    'nav.work.videos.title': 'Videos',
    'nav.work.videos.desc': 'YouTube and edited videos',

    'site.title': 'Belal Amr',
    'hero.pretitle': 'Hello World',
    'hero.title_html':
      'I am <span data-site-title>Belal</span>, <br>a Full-Stack <br>&amp; mobile app <br>developer based <br>in Egypt.',
    'hero.cta.work': 'View My Work',
    'hero.cta.contact': 'Get in Touch',

    'about.pretitle': 'About',
    'about.cv': 'Download CV',
    'about.expertise': 'Expertise',
    'skill.1': 'Full-stack web development',
    'skill.2': 'AI chat assistants',
    'skill.3': 'Supabase & Vercel',
    'skill.4': 'Mobile apps',
    'skill.5': 'C++ & C#',

    'xp.heading': 'Experience & Projects',
    'xp.freelance.title': 'Freelance Web Developer',
    'xp.freelance.meta': 'College team projects',
    'xp.freelance.when': '2026 · about 3 months',
    'xp.freelance.desc':
      'Built websites for real customers, and worked on video editing and graphic design such as banners and logos.',
    'xp.basmagi.meta': 'Solo project · Educational platform',
    'xp.basmagi.when': 'Active',
    'xp.basmagi.desc':
      'Interactive quizzes and lessons with sign-in, admin dashboards, Gemini AI, and an MCP server that lets AI assistants browse the platform and draft quizzes for human review.',
    'xp.more.title': 'More solo projects',
    'xp.more.meta': 'Web and Android',
    'xp.more.when': 'Active',
    'xp.more.desc_html':
      '<a href="https://al-seerah.vercel.app/" target="_blank" rel="noopener noreferrer">Al-Seerah</a>: 30 stations of the Prophet\'s life, on the web and Android. <a href="https://rofoof-almasajid.vercel.app/" target="_blank" rel="noopener noreferrer">Rofoof Al-Masajid</a>: a community catalog of mosque-library books in Egypt. <a href="https://mr-amr-mohamed.vercel.app/" target="_blank" rel="noopener noreferrer">Mr. Amr Mohamed</a>: a portfolio with AI chat and an admin dashboard.',

    'edu.heading': 'Education',
    'edu.school': 'Minya National University',
    'edu.meta': 'Faculty of Computers & AI · Artificial Intelligence',
    'edu.when': 'Expected graduation 2028',
    'edu.desc': 'Third year of four.',

    'works.pretitle': 'Featured Works',
    'works.subtitle':
      'A selection of my favorite websites, apps, designs, components and videos. Feel free to check them out.',
    'works.browse': 'Browse all work by category',

    'tm.heading': 'Testimonials',
    'tm.open': 'Write a testimonial',
    'tm.invite': "Worked or studied with me? I'd love to hear what it was like, in Arabic or English.",
    'tm.dialog.title': 'Write a testimonial',
    'tm.form.name': 'Your name',
    'tm.form.relationship_html': 'Your relationship to me <span>(optional)</span>',
    'tm.form.relationship_placeholder': 'Friend in college, relative…',
    'tm.form.testimony': 'Your testimony',
    'tm.form.send': 'Send testimonial',
    'tm.form.note': 'Your name, relationship and words may be shown publicly after I review them.',
    'tm.success.title': 'Thank you!',
    'tm.success.body': 'Your testimonial was sent. It will appear here after I review it.',
    'tm.success.done': 'Done',
    'tm.lead': 'In the words of people who have worked and studied with me.',
    'tm.more': 'Read more',
    'tm.less': 'Show less',
    'cmp.eyebrow': 'UI Component',
    'cmp.close': 'Close',
    'cmp.full_page': 'Open full page',
    'cmp.view_page': 'View page',
    'cmp.format': 'Format',
    'cmp.view': 'View',
    'cmp.preview': 'Preview',
    'cmp.code': 'Code',
    'cmp.expand': 'Expand preview',
    'cmp.collapse': 'Collapse preview',
    'cmp.width': 'Preview width',
    'cmp.device': 'Device to preview',
    'cmp.devices': 'Devices',
    'cmp.desktop': 'Desktop',
    'cmp.mobile': 'Mobile',
    'cmp.frame_title': 'Component preview',
    'cmp.loading': 'Loading preview…',
    'cmp.no_files': 'No source files available.',
    'cmp.copied': 'Copied.',
    'cmp.copied_btn': 'Copied',
    'cmp.copy_failed': 'Copy failed',
    'cmp.copy_failed_long': 'Copy failed. Select the text and copy it manually.',
    'cmp.copy_code': 'Copy code',
    'cmp.copy_files': 'Copy code ({n} files)',
    'cmp.copy_prompt': 'Copy prompt',
    'cmp.prompt_hint': 'Copy a prompt for an AI assistant, with the code included',
    'cmp.download_zip': 'Download .zip',
    'cmp.download_file': 'Download file',
    'cmp.files': 'Files',
    'cmp.dependencies': 'Dependencies',
    'detail.component': 'Component',
    'detail.gallery': 'Gallery',
    'detail.video': 'Video',
    'detail.open_case': 'Open case',
    'detail.open_video': 'Open video link',
    'detail.back_to': 'Back to {name}',
    'detail.back_portfolio': 'Back to portfolio',
    'detail.not_found': 'Work item not found',
    'detail.not_found_body': 'This page may have been unpublished, renamed, or moved.',
    'detail.browse': 'Browse {name}',
    'detail.go_home': 'Go home',
    'detail.loading': 'Loading…',
    'detail.unavailable': 'This work item is temporarily unavailable. Please try again later.',
    'type.website': 'Websites',
    'type.app_tool': 'Apps & Tools',
    'type.graphic_case': 'Graphic Designs',
    'type.ui_component': 'UI Components',
    'type.edited_video': 'Videos',

    'contact.pretitle': 'Get In Touch',
    'contact.subtitle':
      'I love to hear from you. Whether you have a question or just want to chat about Programming, tech & development — shoot me a message.',
    'contact.reach': 'Reach me at',
    'contact.social': 'Social',
    'contact.cta': 'Say Hello.',
    'contact.copy': 'Copy',
    'contact.copied': 'Copied!',
    'contact.copy_failed': 'Failed',
    'contact.copy_aria': 'Copy email address',

    'footer.name': 'Belal Amr Mohamed',
    'footer.admin': 'Admin',
    'footer.top': 'Back to Top',

    'common.loading': 'Loading…',
    'common.unavailable': 'This section is temporarily unavailable. Please try again later.',
    'pv.prev': 'Previous project',
    'pv.next': 'Next project',
    'pv.close': 'Close preview',
    'pv.open_project': 'Open project ',
    'pv.open_component': 'Open component ',
    'pv.open_image': 'Open image ',
    'pv.source_github': 'Source on GitHub',
    'pv.get_android': 'Get it on Android',
    'pv.android_full': 'Android (Full APK)',
    'pv.android_lite': 'Android (Lite APK)',
    'pv.watch_youtube': 'Watch on YouTube ',
    'pv.category': 'Category',
    'pv.slug': 'Slug',
    'pv.youtube_video': 'YouTube video',
    'pv.graphic_design': 'Graphic design',
    'pv.video': 'Video',
    'pv.project': 'Project',
    'pv.no_images': 'No images yet.',
    'pv.empty_projects': 'Projects will appear here soon.',

    'page.websites.title': 'Websites | Belal Amr',
    'page.websites.description': 'Websites designed and built by Belal Amr Mohamed.',
    'page.websites.heading': 'Websites',
    'page.websites.subtitle': 'Websites and traditional site builds.',
    'page.websites.empty': 'Websites will appear here soon.',

    'page.apps.title': 'Apps & Tools | Belal Amr',
    'page.apps.description': 'Web apps, software projects and utilities by Belal Amr Mohamed.',
    'page.apps.heading': 'Apps & Tools',
    'page.apps.subtitle': 'Web apps, software projects, utilities and interactive tools.',
    'page.apps.empty': 'Apps & Tools will appear here soon.',

    'page.graphics.title': 'Graphic Designs | Belal Amr',
    'page.graphics.description': 'Logos, thumbnails, banners and brand visuals designed by Belal Amr Mohamed, grouped by client or project.',
    'page.graphics.heading': 'Graphic Designs',
    'page.graphics.subtitle': 'Brand and social visuals grouped by client or project.',
    'page.graphics.empty': 'Graphic designs will appear here soon.',

    'page.components.title': 'UI Components | Belal Amr',
    'page.components.description': 'UI components by Belal Amr Mohamed: live previews with copyable source in React + TypeScript + Tailwind and plain HTML/CSS/JS.',
    'page.components.heading': 'UI Components',
    'page.components.subtitle': 'Reusable interface pieces with a live preview and the source to copy.',
    'page.components.search': 'Search components',
    'page.components.no_match': 'No components match your search.',
    'page.components.empty': 'No components published yet.',
    'page.components.mcp_title': 'Connect with Claude (MCP)',
    'page.components.mcp_desc': 'Add this public MCP server to Claude Code or any MCP client to browse, search, and integrate published UI components — plus get context about Belal Amr.',
    'page.components.mcp_copy_url': 'Copy URL',
    'page.components.mcp_copy_config': 'Copy JSON config',

    'page.videos.title': 'Videos | Belal Amr',
    'page.videos.description': "Videos from Belal Amr Mohamed's YouTube channels and videos he has edited.",
    'page.videos.heading': 'Videos',
    'page.videos.subtitle': 'Videos from my YouTube channels, and videos I edited for others.',
    'page.videos.yt_heading': 'From my YouTube channels',
    'page.videos.edited_heading': 'Videos I edited',
    'page.videos.empty': 'Videos will appear here soon.',
  },

  ar: {
    'meta.title': 'بلال عمرو محمد | مطوّر ويب وتطبيقات متكامل',
    'meta.description':
      'بلال عمرو محمد، مطوّر مواقع وتطبيقات أندرويد متكامل من مصر. مواقع ويب، تطبيقات، ومساعدات ذكاء اصطناعي للعملاء في العالم العربي والعالم.',
    'nav.brand': 'بلال.',
    'nav.work': 'أعمالي',
    'nav.about': 'عنّي',
    'nav.contact': 'تواصل معي',
    'nav.menu': 'القائمة',
    'nav.work.websites.title': 'المواقع الإلكترونية',
    'nav.work.websites.desc': 'مواقع وتطبيقات ويب متكاملة',
    'nav.work.apps.title': 'التطبيقات والأدوات',
    'nav.work.apps.desc': 'تطبيقات ويب وأدوات عملية',
    'nav.work.graphics.title': 'التصاميم الجرافيكية',
    'nav.work.graphics.desc': 'الهويات البصرية ودراسات التصميم',
    'nav.work.components.title': 'مكوّنات الواجهة',
    'nav.work.components.desc': 'معاينات حيّة مع الكود المصدري',
    'nav.work.videos.title': 'الفيديوهات',
    'nav.work.videos.desc': 'مقاطع يوتيوب ومونتاج',

    'site.title': 'بلال عمرو',
    'hero.pretitle': 'أهلاً بك',
    'hero.title_html':
      'أنا <span data-site-title>بلال عمرو</span>، <br>مطوّر ويب <br>وتطبيقات متكامل <br>أقيم في <br>مصر.',
    'hero.cta.work': 'تصفّح أعمالي',
    'hero.cta.contact': 'تواصل معي',

    'about.pretitle': 'عنّي',
    'about.bio':
      'مرحباً، أنا بلال عمرو محمد، مطوّر ويب وتطبيقات جوال من بني سويف، مصر، وطالب ذكاء اصطناعي بجامعة المنيا الأهلية. أبني المواقع والتطبيقات من البداية حتى الإطلاق: الواجهة، قاعدة البيانات، تسجيل الدخول، والنشر. أتخصّص في دمج مساعدات الذكاء الاصطناعي التي تفهم الموقع الذي تعمل عليه، وأستمتع بالعمل على المشاريع ذات الطابع الإسلامي. أعمل مع عملاء من العالم العربي وخارجه.',
    'about.cv': 'تحميل السيرة الذاتية',
    'about.expertise': 'الخبرات',
    'skill.1': 'تطوير الويب المتكامل (Full-Stack)',
    'skill.2': 'مساعدات الدردشة بالذكاء الاصطناعي',
    'skill.3': 'Supabase و Vercel',
    'skill.4': 'تطبيقات الجوال',
    'skill.5': 'C++ و C#',

    'xp.heading': 'الخبرات والمشاريع',
    'xp.freelance.title': 'مطوّر ويب حر',
    'xp.freelance.meta': 'مشاريع ضمن فريق في الجامعة',
    'xp.freelance.when': '2026 · نحو 3 أشهر',
    'xp.freelance.desc':
      'بناء مواقع إلكترونية لعملاء حقيقيين، بالإضافة إلى العمل في المونتاج والتصميم الجرافيكي مثل البنرات والشعارات.',
    'xp.basmagi.meta': 'مشروع فردي · منصة تعليمية',
    'xp.basmagi.when': 'نشط',
    'xp.basmagi.desc':
      'اختبارات ودروس تفاعلية مع تسجيل الدخول ولوحات تحكم وذكاء Gemini وخادم MCP يتيح لمساعدات الذكاء الاصطناعي تصفّح المنصة وإعداد مسودات اختبارات للمراجعة البشرية.',
    'xp.more.title': 'مشاريع فردية أخرى',
    'xp.more.meta': 'ويب وأندرويد',
    'xp.more.when': 'نشط',
    'xp.more.desc_html':
      '<a href="https://al-seerah.vercel.app/" target="_blank" rel="noopener noreferrer">رحلة في السيرة</a>: 30 محطة من سيرة النبي ﷺ على الويب وأندرويد. <a href="https://rofoof-almasajid.vercel.app/" target="_blank" rel="noopener noreferrer">رفوف المساجد</a>: فهرس مجتمعي لكتب مكتبات المساجد في مصر. <a href="https://mr-amr-mohamed.vercel.app/" target="_blank" rel="noopener noreferrer">أ. عمرو محمد</a>: معرض أعمال مزوّد بمحادثة ذكاء اصطناعي ولوحة تحكم.',

    'edu.heading': 'التعليم',
    'edu.school': 'جامعة المنيا الأهلية',
    'edu.meta': 'كلية الحاسبات والذكاء الاصطناعي · قسم الذكاء الاصطناعي',
    'edu.when': 'التخرّج المتوقّع 2028',
    'edu.desc': 'الفرقة الثالثة من أربع سنوات.',

    'works.pretitle': 'أعمال مختارة',
    'works.subtitle':
      'مجموعة من أبرز المواقع والتطبيقات والتصاميم ومكوّنات الواجهة والفيديوهات التي عملت عليها. تفضّل بتصفّحها.',
    'works.browse': 'تصفّح جميع الأعمال حسب الفئة',

    'tm.heading': 'آراء وتزكيات',
    'tm.open': 'اكتب تزكية',
    'tm.invite': 'هل عملت أو درست معي؟ يسعدني سماع رأيك بالعربية أو الإنجليزية.',
    'tm.dialog.title': 'اكتب تزكية',
    'tm.form.name': 'اسمك',
    'tm.form.relationship_html': 'علاقتك بي <span>(اختياري)</span>',
    'tm.form.relationship_placeholder': 'زميل دراسة، قريب، عميل…',
    'tm.form.testimony': 'شهادتك أو رأيك',
    'tm.form.send': 'إرسال التزكية',
    'tm.form.note': 'قد يظهر اسمك وعلاقتك وكلماتك للعموم بعد مراجعتها.',
    'tm.success.title': 'شكراً لك!',
    'tm.success.body': 'تم إرسال تزكيتك بنجاح، وستظهر هنا بعد مراجعتها.',
    'tm.success.done': 'تم',
    'tm.lead': 'بكلمات من عملوا ودرسوا معي.',
    'tm.more': 'اقرأ المزيد',
    'tm.less': 'عرض أقل',
    'cmp.eyebrow': 'مكوّن واجهة',
    'cmp.close': 'إغلاق',
    'cmp.full_page': 'فتح بملء الصفحة',
    'cmp.view_page': 'عرض الصفحة',
    'cmp.format': 'الصيغة',
    'cmp.view': 'العرض',
    'cmp.preview': 'معاينة',
    'cmp.code': 'الكود',
    'cmp.expand': 'توسيع المعاينة',
    'cmp.collapse': 'تصغير المعاينة',
    'cmp.width': 'عرض المعاينة',
    'cmp.device': 'جهاز المعاينة',
    'cmp.devices': 'الأجهزة',
    'cmp.desktop': 'سطح المكتب',
    'cmp.mobile': 'الهاتف',
    'cmp.frame_title': 'معاينة المكوّن',
    'cmp.loading': 'جارٍ تحميل المعاينة…',
    'cmp.no_files': 'لا توجد ملفات مصدرية.',
    'cmp.copied': 'تم النسخ.',
    'cmp.copied_btn': 'تم النسخ',
    'cmp.copy_failed': 'فشل النسخ',
    'cmp.copy_failed_long': 'فشل النسخ. حدّد النص وانسخه يدوياً.',
    'cmp.copy_code': 'نسخ الكود',
    'cmp.copy_files': 'نسخ الكود (عدد الملفات: {n})',
    'cmp.copy_prompt': 'نسخ الأمر للذكاء الاصطناعي',
    'cmp.prompt_hint': 'انسخ أمراً لمساعد الذكاء الاصطناعي يتضمن الكود',
    'cmp.download_zip': 'تنزيل ملف zip',
    'cmp.download_file': 'تنزيل الملف',
    'cmp.files': 'الملفات',
    'cmp.dependencies': 'الاعتماديات',
    'detail.component': 'المكوّن',
    'detail.gallery': 'المعرض',
    'detail.video': 'الفيديو',
    'detail.open_case': 'فتح دراسة الحالة',
    'detail.open_video': 'فتح رابط الفيديو',
    'detail.back_to': 'العودة إلى {name}',
    'detail.back_portfolio': 'العودة إلى معرض الأعمال',
    'detail.not_found': 'العمل غير موجود',
    'detail.not_found_body': 'ربما أُلغي نشر هذه الصفحة أو تغيّر اسمها أو مكانها.',
    'detail.browse': 'تصفّح {name}',
    'detail.go_home': 'الرئيسية',
    'detail.loading': 'جارٍ التحميل…',
    'detail.unavailable': 'هذا العمل غير متاح مؤقتاً. حاول مرة أخرى لاحقاً.',
    'type.website': 'المواقع',
    'type.app_tool': 'التطبيقات والأدوات',
    'type.graphic_case': 'التصاميم الجرافيكية',
    'type.ui_component': 'مكوّنات الواجهة',
    'type.edited_video': 'الفيديوهات',

    'contact.pretitle': 'تواصل معي',
    'contact.subtitle':
      'يسعدني دائماً التواصل معك. سواء كان لديك سؤال، أو مشروع تود تنفيذه، أو فقط للحديث عن البرمجة والتقنية — أرسل لي رسالة.',
    'contact.reach': 'راسلني على',
    'contact.social': 'حساباتي',
    'contact.cta': 'أرسل رسالة.',
    'contact.copy': 'نسخ',
    'contact.copied': 'تم النسخ!',
    'contact.copy_failed': 'تعذّر النسخ',
    'contact.copy_aria': 'نسخ البريد الإلكتروني',

    'footer.name': 'بلال عمرو محمد',
    'footer.admin': 'الإدارة',
    'footer.top': 'العودة للأعلى',

    'common.loading': 'جارٍ التحميل…',
    'common.unavailable': 'هذا القسم غير متاح مؤقتاً. يُرجى المحاولة مرة أخرى لاحقاً.',
    'pv.prev': 'المشروع السابق',
    'pv.next': 'المشروع التالي',
    'pv.close': 'إغلاق المعاينة',
    'pv.open_project': 'فتح المشروع ',
    'pv.open_component': 'فتح المكوّن ',
    'pv.open_image': 'فتح الصورة ',
    'pv.source_github': 'الكود على GitHub',
    'pv.get_android': 'حمّله على أندرويد',
    'pv.android_full': 'أندرويد (النسخة الكاملة APK)',
    'pv.android_lite': 'أندرويد (النسخة الخفيفة APK)',
    'pv.watch_youtube': 'مشاهدة على يوتيوب ',
    'pv.category': 'التصنيف',
    'pv.slug': 'المعرّف',
    'pv.youtube_video': 'فيديو يوتيوب',
    'pv.graphic_design': 'تصميم جرافيكي',
    'pv.video': 'فيديو',
    'pv.project': 'مشروع',
    'pv.no_images': 'لا توجد صور بعد.',
    'pv.empty_projects': 'ستظهر المشاريع هنا قريباً.',

    'page.websites.title': 'المواقع الإلكترونية | بلال عمرو',
    'page.websites.description': 'مواقع إلكترونية من تصميم وتطوير بلال عمرو محمد.',
    'page.websites.heading': 'المواقع الإلكترونية',
    'page.websites.subtitle': 'مواقع ويب كاملة ومنصات مخصّصة.',
    'page.websites.empty': 'ستظهر المواقع الإلكترونية هنا قريباً.',

    'page.apps.title': 'التطبيقات والأدوات | بلال عمرو',
    'page.apps.description': 'تطبيقات ويب ومشاريع برمجية وأدوات من تطوير بلال عمرو محمد.',
    'page.apps.heading': 'التطبيقات والأدوات',
    'page.apps.subtitle': 'تطبيقات ويب، مشاريع برمجية، أدوات عملية وتفاعلية.',
    'page.apps.empty': 'ستظهر التطبيقات والأدوات هنا قريباً.',

    'page.graphics.title': 'التصاميم الجرافيكية | بلال عمرو',
    'page.graphics.description': 'شعارات وصور مصغّرة وبنرات وهويات بصرية من تصميم بلال عمرو محمد.',
    'page.graphics.heading': 'التصاميم الجرافيكية',
    'page.graphics.subtitle': 'هويات بصرية وتصاميم منصات التواصل مجمّعة حسب العميل أو المشروع.',
    'page.graphics.empty': 'ستظهر التصاميم الجرافيكية هنا قريباً.',

    'page.components.title': 'مكوّنات الواجهة | بلال عمرو',
    'page.components.description': 'مكوّنات واجهة مستخدم من تطوير بلال عمرو محمد مع معاينة حيّة وكود مصدري جاهز للنسخ.',
    'page.components.heading': 'مكوّنات الواجهة',
    'page.components.subtitle': 'عناصر واجهة قابلة لإعادة الاستخدام مع معاينة حيّة وكود مصدري للنسخ.',
    'page.components.search': 'ابحث في المكوّنات',
    'page.components.no_match': 'لا توجد مكوّنات مطابقة لبحثك.',
    'page.components.empty': 'لم تُنشر مكوّنات بعد.',
    'page.components.mcp_title': 'الربط مع Claude (MCP)',
    'page.components.mcp_desc': 'أضف خادم MCP العام هذا إلى Claude Code أو أي عميل MCP لتصفح المكوّنات المنشورة والبحث فيها ودمجها في مشروعك مع سياق عن بلال عمرو.',
    'page.components.mcp_copy_url': 'نسخ الرابط',
    'page.components.mcp_copy_config': 'نسخ إعدادات JSON',

    'page.videos.title': 'الفيديوهات | بلال عمرو',
    'page.videos.description': 'فيديوهات من قنوات بلال عمرو محمد على يوتيوب وفيديوهات قام بمونتاجها.',
    'page.videos.heading': 'الفيديوهات',
    'page.videos.subtitle': 'مقاطع من قنواتي على يوتيوب، وفيديوهات قمت بمونتاجها للآخرين.',
    'page.videos.yt_heading': 'من قنواتي على يوتيوب',
    'page.videos.edited_heading': 'فيديوهات قمت بمونتاجها',
    'page.videos.empty': 'ستظهر الفيديوهات هنا قريباً.',
  },
};

const originals = new WeakMap();
const observedNodes = new WeakSet();

function guardText(el, arValue) {
  if (!el || !arValue || !window.MutationObserver || observedNodes.has(el)) return;
  observedNodes.add(el);
  let reapplying = false;
  const observer = new MutationObserver(() => {
    if (reapplying || getLang() !== 'ar') return;
    if (el.textContent.trim() !== arValue.trim()) {
      const store = originals.get(el) || {};
      store.text = el.textContent;
      originals.set(el, store);
      reapplying = true;
      el.textContent = arValue;
      reapplying = false;
    }
  });
  observer.observe(el, { childList: true, characterData: true, subtree: true });
}

function attachCmsGuards() {
  if (typeof window === 'undefined' || !window.MutationObserver) return;
  guardText(document.querySelector('[data-setting="about_bio"]'), TRANSLATIONS.ar['about.bio']);
  document.querySelectorAll('[data-site-title]').forEach((el) => {
    guardText(el, TRANSLATIONS.ar['site.title']);
  });
}

export function getLang() {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (SUPPORTED.has(saved)) return saved;
  } catch {
    // ignore storage errors
  }
  return document.documentElement.lang === 'ar' ? 'ar' : 'en';
}

export function t(key, lang = isI18nDisabled() ? 'en' : getLang()) {
  return TRANSLATIONS[lang]?.[key] ?? TRANSLATIONS.en[key] ?? key;
}

function captureOriginal(el, mode) {
  if (!originals.has(el)) {
    originals.set(el, {});
  }
  const store = originals.get(el);
  if (mode === 'text' && store.text === undefined) store.text = el.textContent;
  if (mode === 'html' && store.html === undefined) store.html = el.innerHTML;
  if (mode === 'placeholder' && store.placeholder === undefined) {
    store.placeholder = el.getAttribute('placeholder') || '';
  }
  if (mode === 'aria' && store.aria === undefined) {
    store.aria = el.getAttribute('aria-label') || '';
  }
  if (mode === 'title' && store.title === undefined) {
    store.title = el.getAttribute('title') || '';
  }
  return store;
}

export function isI18nDisabled() {
  if (typeof document === 'undefined') return false;
  return (
    document.documentElement.hasAttribute('data-i18n-disabled') ||
    (typeof window !== 'undefined' && /^\/admin(?:\/|$)/.test(window.location.pathname))
  );
}

function applyTranslations(lang) {
  const isAr = lang === 'ar';
  document.documentElement.lang = lang;
  document.documentElement.dir = isAr ? 'rtl' : 'ltr';

  const pageKey = document.documentElement.dataset.pageKey;
  const titleKey = pageKey ? `page.${pageKey}.title` : 'meta.title';
  const descKey = pageKey ? `page.${pageKey}.description` : 'meta.description';
  document.title = t(titleKey, lang);
  const metaDesc = document.querySelector('meta[name="description"]');
  if (metaDesc) metaDesc.setAttribute('content', t(descKey, lang));

  document.querySelectorAll('[data-i18n]').forEach((el) => {
    const key = el.getAttribute('data-i18n');
    const orig = captureOriginal(el, 'text');
    const value = TRANSLATIONS[lang]?.[key];
    if (isAr && value !== undefined) {
      el.textContent = value;
    } else if (!isAr) {
      el.textContent = value !== undefined ? value : orig.text;
    }
  });

  document.querySelectorAll('[data-i18n-html]').forEach((el) => {
    const key = el.getAttribute('data-i18n-html');
    const orig = captureOriginal(el, 'html');
    const value = TRANSLATIONS[lang]?.[key];
    if (isAr && value !== undefined) {
      el.innerHTML = value;
    } else if (!isAr) {
      el.innerHTML = value !== undefined ? value : orig.html;
    }
  });

  // Ensure [data-site-title] displays the Arabic name in AR mode and the
  // original/CMS English title in EN mode.
  document.querySelectorAll('[data-site-title]').forEach((el) => {
    const orig = captureOriginal(el, 'text');
    if (isAr) {
      if (el.textContent.trim() !== TRANSLATIONS.ar['site.title']) {
        orig.text = el.textContent;
      }
      el.textContent = TRANSLATIONS.ar['site.title'];
    } else {
      el.textContent = orig.text || TRANSLATIONS.en['site.title'];
    }
  });

  document.querySelectorAll('[data-i18n-placeholder]').forEach((el) => {
    const key = el.getAttribute('data-i18n-placeholder');
    const orig = captureOriginal(el, 'placeholder');
    const value = TRANSLATIONS[lang]?.[key];
    el.setAttribute('placeholder', isAr && value !== undefined ? value : value ?? orig.placeholder);
  });

  document.querySelectorAll('[data-i18n-aria-label]').forEach((el) => {
    const key = el.getAttribute('data-i18n-aria-label');
    const orig = captureOriginal(el, 'aria');
    const value = TRANSLATIONS[lang]?.[key];
    el.setAttribute('aria-label', isAr && value !== undefined ? value : value ?? orig.aria);
  });

  document.querySelectorAll('[data-i18n-title]').forEach((el) => {
    const key = el.getAttribute('data-i18n-title');
    const orig = captureOriginal(el, 'title');
    const value = TRANSLATIONS[lang]?.[key];
    el.setAttribute('title', isAr && value !== undefined ? value : value ?? orig.title);
  });

  // Update every language toggle button on the page (desktop + mobile)
  document.querySelectorAll('[data-lang-toggle]').forEach((btn) => {
    btn.textContent = isAr ? 'EN' : 'العربية';
    btn.setAttribute('lang', isAr ? 'en' : 'ar');
    btn.setAttribute('aria-label', isAr ? 'Switch to English' : 'التبديل إلى العربية');
    btn.setAttribute('aria-pressed', String(isAr));
  });

  // Re-attach observers in case data-i18n-html replaced [data-site-title] nodes
  attachCmsGuards();
}

export function setLang(lang) {
  const next = SUPPORTED.has(lang) ? lang : 'en';
  try {
    localStorage.setItem(STORAGE_KEY, next);
  } catch {
    // ignore storage errors
  }
  applyTranslations(next);
  window.dispatchEvent(new CustomEvent('belal:langchange', { detail: { lang: next } }));
  return next;
}

export function toggleLang() {
  return setLang(getLang() === 'ar' ? 'en' : 'ar');
}

export function initI18n() {
  if (isI18nDisabled()) {
    document.documentElement.lang = 'en';
    document.documentElement.dir = 'ltr';
    return;
  }

  const lang = getLang();
  applyTranslations(lang);

  if (!document.documentElement.dataset.i18nBound) {
    document.documentElement.dataset.i18nBound = '1';
    document.addEventListener('click', (event) => {
      const btn = event.target.closest?.('[data-lang-toggle]');
      if (!btn) return;
      event.preventDefault();
      toggleLang();
    });
  }
}

if (typeof window !== 'undefined' && typeof document !== 'undefined') {
  window.BELAL_I18N = { getLang, setLang, toggleLang, t };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initI18n, { once: true });
  } else {
    initI18n();
  }
}
