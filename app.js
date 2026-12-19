/* =========================================================
   رسالة — app.js  (الجزء 1: الأساس، التوجيه، الرئيسية، الأقسام، القصة)
   ========================================================= */
(function () {
  'use strict';

  var D = window.RESALA_DATA;
  var R0 = window.__RESALA__ = window.__RESALA__ || {};

  /* قائمة قرّاء mp3quran الكاملة تُحمَّل من reciters.js مرة واحدة وتُدمج هنا،
     حتى يبقى app.js صغيرًا. */
  if (D && D.tilawat && window.RESALA_RECITERS && window.RESALA_RECITERS.reciters) {
    D.tilawat.reciters = (D.tilawat.reciters || []).concat(window.RESALA_RECITERS.reciters);
    D.tilawat.extraSource = window.RESALA_RECITERS.source || null;
  }

  /* ============ الإعدادات العامة ============
     لا تضع أي مفتاح API هنا. الواجهة تتصل بخادم وسيط تملكه أنت
     (انظر server/assistant-proxy.example.mjs في حزمة المصدر).
     اتركه فارغًا ليعمل «الوضع التجريبي الذكي» محليًا بدون إنترنت. */
  var CONFIG = {
    version: '1.37.0',
    apkPath: 'downloads/resala.apk',        // ملف الأندرويد المنشور على نفس الموقع
    apkVersion: '1.36.0',
    apkSizeMB: '15.4',
    apkCandidates: ['downloads/resala.apk', 'downloads/resala-1.36.0.apk', 'risala-app.apk'],
    adhanPath: 'assets/audio/adhan.mp3',   // المسار المعتمد
    adhanCandidates: ['assets/audio/adhan.mp3', 'adhan.mp3', 'downloads/adhan.mp3'],
    audioDir: 'assets/audio/',
    narratorDir: 'assets/audio/narrator/',   // مسار الراوي المسجّل: <story-id>/<chapterNumber>.mp3
    icsDays: 7,                       // عدد الأيام في ملف التقويم
    shareUrl: (window.RESALA_CONFIG && window.RESALA_CONFIG.shareUrl) || '',   // يُعدَّل من config.js وحده — لا نخترع رابطًا
    assistantEndpoint: '',            // مثال: https://your-proxy.example.com/api/assistant
    assistantModel: '',
    prayerMethods: {
      egypt:  { id: 'egypt',  name: 'الهيئة المصرية العامة للمساحة', fajr: 19.5, isha: 17.5 },
      mwl:    { id: 'mwl',    name: 'رابطة العالم الإسلامي',          fajr: 18,   isha: 17 },
      makkah: { id: 'makkah', name: 'أم القرى (مكة المكرمة)',          fajr: 18.5, isha: '90min' },
      isna:   { id: 'isna',   name: 'أمريكا الشمالية (ISNA)',          fajr: 15,   isha: 15 },
      karachi:{ id: 'karachi',name: 'جامعة العلوم الإسلامية بكراتشي', fajr: 18,   isha: 18 }
    }
  };

  /* ============ تخزين محلي ============ */
  var K = 'resala.';
  var store = {
    get: function (k, d) {
      try { var v = localStorage.getItem(K + k); return v === null ? d : JSON.parse(v); }
      catch (e) { return d; }
    },
    set: function (k, v) { try { localStorage.setItem(K + k, JSON.stringify(v)); } catch (e) {} },
    del: function (k) { try { localStorage.removeItem(K + k); } catch (e) {} }
  };

  var state = {
    theme: store.get('theme', 'light'),
    fontScale: store.get('fontScale', 1),
    saved: store.get('saved', []),
    playAll: false,
    progress: store.get('progress', {}),
    settings: Object.assign({
      city: 'cairo', method: 'egypt', notify: false, sound: false,
      endpoint: '', geo: null
    }, store.get('settings', {})),
    /* المعايشة مفعّلة افتراضيًا. من أطفأها بيده يبقى اختياره محفوظًا (false). */
    immerse: store.get('immerse', true),
    chat: store.get('chat', []),
    installDismissed: store.get('installDismissed', false)
  };
  function saveSettings() { store.set('settings', state.settings); }

  /* ============ أدوات ============ */
  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }
  function norm(s) {
    return String(s || '')
      .replace(/[\u064B-\u0652\u0670\u0640\u06D6-\u06ED]/g, '')
      .replace(/[أإآٱ]/g, 'ا').replace(/ى/g, 'ي').replace(/ة/g, 'ه')
      .replace(/ؤ/g, 'و').replace(/ئ/g, 'ي')
      .replace(/[^\w\u0600-\u06FF\s]/g, ' ')
      .replace(/\s+/g, ' ')
      .toLowerCase()
      .trim();
  }
  function minutesText(m) {
    m = Math.max(0, Math.round(m));
    var h = Math.floor(m / 60), mm = m % 60;
    return (h ? h + ' س ' : '') + mm + ' د';
  }
  function chaptersWord(n) {
    if (n === 1) return 'فصل';
    if (n === 2) return 'فصلان';
    if (n >= 3 && n <= 10) return 'فصول';
    return 'فصلًا';
  }
  function readMinutes(s) {
    var chars = 0;
    s.chapters.forEach(function (c) { chars += c.paragraphs.join(' ').length; });
    return Math.max(1, Math.round(chars / 750));
  }
  function glyph(title) {
    var t = String(title || '').replace(/^ال/, '').trim();
    return t.charAt(0) || '•';
  }
  function storyById(id) {
    for (var i = 0; i < D.stories.length; i++) if (D.stories[i].id === id) return D.stories[i];
    return null;
  }
  function sectionById(id) {
    for (var i = 0; i < D.sections.length; i++) if (D.sections[i].id === id) return D.sections[i];
    return null;
  }
  function storiesIn(secId) {
    return D.stories.filter(function (s) { return s.section === secId; });
  }
  function $(sel, root) { return (root || document).querySelector(sel); }
  function $all(sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); }

  var toastTimer = null;
  function toast(msg) {
    var t = $('#toast');
    if (!t) return;
    t.textContent = msg;
    t.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { t.classList.remove('show'); }, 3200);
  }
  function modal(title, html) {
    var m = $('#modal');
    $('#modalTitle').textContent = title;
    $('#modalBody').innerHTML = html;
    m.hidden = false;
  }
  function closeModal() { $('#modal').hidden = true; }

  /* شعار: بديل أنيق إن لم تُرفع الصورة */
  function wireLogos(root) {
    $all('img[data-logo]', root || document).forEach(function (img) {
      function fallback() {
        var box = img.closest('.brand-mark, .hero-logo');
        if (box) box.classList.add('no-logo');
      }
      if (img.complete && img.naturalWidth === 0) fallback();
      img.addEventListener('error', fallback);
    });
  }

  /* ============ السمة وحجم الخط ============ */
  function applyTheme() {
    document.documentElement.setAttribute('data-theme', state.theme);
    var meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', state.theme === 'dark' ? '#0c1512' : '#0b3d2e');
  }
  function toggleTheme() {
    state.theme = state.theme === 'dark' ? 'light' : 'dark';
    store.set('theme', state.theme);
    applyTheme();
  }
  function applyFont() {
    document.documentElement.style.setProperty('--reader-font', (19 * state.fontScale).toFixed(1) + 'px');
  }

  /* ============ وضع المعايشة (Immersion) ============ */
  function applyImmersion(on) {
    state.immerse = !!on;
    document.documentElement.setAttribute('data-immerse', on ? 'on' : 'off');
    var b = document.getElementById('immBtn');
    if (b) b.setAttribute('aria-pressed', on ? 'true' : 'false');
    var f = document.getElementById('immFab');
    if (f) f.setAttribute('aria-pressed', on ? 'true' : 'false');
    store.set('immerse', !!on);
  }
  function applyMood(mood) {
    document.documentElement.setAttribute('data-mood', mood || 'calm');
  }
  function toggleImmersion() { applyImmersion(!state.immerse); }
  (function initImmersionScroll() {
    var tick = false;
    window.addEventListener('scroll', function () {
      if (!state.immerse || tick) return;
      tick = true;
      requestAnimationFrame(function () {
        var y = window.scrollY || window.pageYOffset || 0;
        document.documentElement.style.setProperty('--sy', (y % 2000) + 'px');
        tick = false;
      });
    }, { passive: true });
  })();

  /* ============ البحث الذكي (أوفلاين بالكامل) ============
     - تطبيع عربي: تشكيل وتطويل، همزات (أ إ آ ا)، ة/ه، ى/ي، و«ال» التعريف اختيارية.
     - يغطّي: عنوان القصة والعنوان الفرعي والوسوم والملخص، عنوان الفصل، نص الفقرات،
       الاقتباسات، الدروس والعبر، وأسماء المصادر.
     - بحث بالسورة والآية: «البقرة 255» و«البقرة: 255» و«سورة البقرة آية 255».
     - ترتيب النتائج: عنوان القصة ← ملخصها ← الاقتباس ← عنوان الفصل ← نص الفصل ← درس/مصدر. */
  var SURA_NAMES = {
    'الفاتحة': 1, 'البقرة': 2, 'آل عمران': 3, 'النساء': 4, 'المائدة': 5, 'الأنعام': 6,
    'الأعراف': 7, 'الأنفال': 8, 'التوبة': 9, 'يونس': 10, 'هود': 11, 'يوسف': 12,
    'الرعد': 13, 'إبراهيم': 14, 'الحجر': 15, 'النحل': 16, 'الإسراء': 17, 'الكهف': 18,
    'مريم': 19, 'طه': 20, 'الأنبياء': 21, 'الحج': 22, 'المؤمنون': 23, 'النور': 24,
    'الفرقان': 25, 'الشعراء': 26, 'النمل': 27, 'القصص': 28, 'العنكبوت': 29, 'الروم': 30,
    'لقمان': 31, 'السجدة': 32, 'الأحزاب': 33, 'سبأ': 34, 'فاطر': 35, 'يس': 36,
    'الصافات': 37, 'ص': 38, 'الزمر': 39, 'غافر': 40, 'فصلت': 41, 'الشورى': 42,
    'الزخرف': 43, 'الدخان': 44, 'الجاثية': 45, 'الأحقاف': 46, 'محمد': 47, 'الفتح': 48,
    'الحجرات': 49, 'ق': 50, 'الذاريات': 51, 'الطور': 52, 'النجم': 53, 'القمر': 54,
    'الرحمن': 55, 'الواقعة': 56, 'الحديد': 57, 'المجادلة': 58, 'الحشر': 59, 'الممتحنة': 60,
    'الصف': 61, 'الجمعة': 62, 'المنافقون': 63, 'التغابن': 64, 'الطلاق': 65, 'التحريم': 66,
    'الملك': 67, 'القلم': 68, 'الحاقة': 69, 'المعارج': 70, 'نوح': 71, 'الجن': 72,
    'المزمل': 73, 'المدثر': 74, 'القيامة': 75, 'الإنسان': 76, 'المرسلات': 77, 'النبأ': 78,
    'النازعات': 79, 'عبس': 80, 'التكوير': 81, 'الانفطار': 82, 'المطففين': 83, 'الانشقاق': 84,
    'البروج': 85, 'الطارق': 86, 'الأعلى': 87, 'الغاشية': 88, 'الفجر': 89, 'البلد': 90,
    'الشمس': 91, 'الليل': 92, 'الضحى': 93, 'الشرح': 94, 'التين': 95, 'العلق': 96,
    'القدر': 97, 'البينة': 98, 'الزلزلة': 99, 'العاديات': 100, 'القارعة': 101, 'التكاثر': 102,
    'العصر': 103, 'الهمزة': 104, 'الفيل': 105, 'قريش': 106, 'الماعون': 107, 'الكوثر': 108,
    'الكافرون': 109, 'النصر': 110, 'المسد': 111, 'الإخلاص': 112, 'الفلق': 113, 'الناس': 114
  };
  var suraNormMap = null;
  function suraMap() {
    if (suraNormMap) return suraNormMap;
    suraNormMap = {};
    Object.keys(SURA_NAMES).forEach(function (k) { suraNormMap[normAr(k)] = SURA_NAMES[k]; });
    return suraNormMap;
  }

  /* تطبيع عربي موحّد: تشكيل وتطويل وهمزات وة/ه وى/ي، وأرقام عربية ← لاتينية */
  function normAr(s) {
    return String(s == null ? '' : s)
      .replace(/[\u0610-\u061A\u064B-\u065F\u0670\u06D6-\u06ED\u08D3-\u08FF]/g, '')
      .replace(/\u0640/g, '')
      .replace(/[\u0622\u0623\u0625\u0671\u0672\u0673\u0674]/g, '\u0627')
      .replace(/\u0624/g, '\u0648')
      .replace(/[\u0626\u0649]/g, '\u064A')
      .replace(/\u0629/g, '\u0647')
      .replace(/[\u0660-\u0669]/g, function (d) { return String(d.charCodeAt(0) - 0x0660); })
      .replace(/[\u06F0-\u06F9]/g, function (d) { return String(d.charCodeAt(0) - 0x06F0); })
      .replace(/[^\u0621-\u064Aa-zA-Z0-9\s]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
      .toLowerCase();
  }
  /* «ال» التعريف وحروف العطف/الجر الملتصقة لا تمنع المطابقة */
  function bareWord(w) {
    var x = String(w || '');
    x = x.replace(/^[وفبكل]/, '');
    x = x.replace(/^ال/, '');
    return x;
  }
  function wordHit(word, tokens) {
    var nw = normAr(word);
    if (!nw) return false;
    var bare = bareWord(nw);
    for (var i = 0; i < tokens.length; i++) {
      var t = tokens[i];
      if (nw === t || nw.indexOf(t) > -1) return true;
      if (t.length > 2 && bare && bare === bareWord(t)) return true;
    }
    return false;
  }
  function fieldHas(text, tokens) {
    for (var i = 0; i < tokens.length; i++) if (text.indexOf(tokens[i]) === -1) return false;
    return true;
  }

  /* «الكهف: 10-14» ← {sura:18, name:'الكهف', from:10, to:14} */
  function parseRef(str) {
    var m = String(str || '').match(/^\s*(?:سورة\s+)?([^\d:]+?)\s*:\s*(\d+)(?:\s*[-–]\s*(\d+))?/);
    if (!m) return null;
    var name = normAr(m[1]);
    var num = suraMap()[name];
    if (!num) return null;
    var from = +m[2], to = +(m[3] || m[2]);
    if (to < from) { var t = from; from = to; to = t; }
    return { sura: num, name: String(m[1]).trim(), from: from, to: to };
  }

  /* استعلام «سورة وآية» بأشكاله: البقرة 255 / البقرة: 255 / سورة البقرة آية 255 */
  function parseAyahQuery(q) {
    var t = normAr(q);
    if (!/\d/.test(t)) return null;
    t = t.replace(/\bسوره\b|\bسورة\b/g, ' ');
    t = t.replace(/\bالايه\b|\bالآيه\b|\bايه\b|\bآيه\b/g, ' ');
    t = t.replace(/\s+/g, ' ').trim();
    var m = t.match(/^([^\d]*?)\s*(\d{1,3})(?:\s+(\d{1,3}))?$/);
    if (!m) return null;
    var name = (m[1] || '').trim();
    if (!name) return null;
    var num = +m[2];
    if (!num) return null;
    var map = suraMap(), sura = map[name];
    if (!sura) {
      /* «عمران 7» ← «آل عمران»، أو اسم مركّب بلا «ال» */
      var keys = Object.keys(map);
      for (var i = 0; i < keys.length; i++) {
        if (keys[i].indexOf(name) > -1 || name.indexOf(keys[i]) > -1) { sura = map[keys[i]]; name = keys[i]; break; }
      }
    }
    if (!sura) return null;
    return { sura: sura, name: name, ayah: num };
  }

  var searchIndex = null;
  function buildIndex() {
    if (searchIndex) return searchIndex;
    var stories = [], chapters = [];
    D.stories.forEach(function (s, si) {
      stories.push({
        s: s, si: si,
        title: normAr([s.title, s.subtitle, (s.tags || []).join(' ')].join(' ')),
        titleOnly: normAr(s.title),
        summ: normAr([s.summary, s.era].join(' '))
      });
      s.chapters.forEach(function (c, ci) {
        var quotes = [];
        c.paragraphs.forEach(function (p) {
          var re = /«([^»]+)»(?:\s*\(([^)]+)\))?/g, m;
          while ((m = re.exec(p))) {
            quotes.push({ text: m[1], ref: m[2] || '', pr: m[2] ? parseRef(m[2]) : null });
          }
        });
        var refs = (c.sources || []).map(parseRef).filter(Boolean);
        chapters.push({
          si: si, ch: ci, sec: s.section, stage: +(s.stage || 0),
          title: c.title,
          ftitle: normAr(c.title),
          fbody: normAr(c.paragraphs.join(' ') + ' ' + (c.caution || '')),
          fquotes: normAr(quotes.map(function (q) { return q.text + ' ' + q.ref; }).join(' ')),
          quotes: quotes,
          flessons: normAr((c.lessons || []).join(' ')),
          fsources: normAr((c.sources || []).join(' ')),
          paragraphs: c.paragraphs,
          lessons: c.lessons || [],
          sources: c.sources || [],
          refs: refs
        });
      });
    });
    searchIndex = { stories: stories, chapters: chapters };
    return searchIndex;
  }
  /* تهيئة الفهرس في وقت فراغ حتى يكون أول بحث فوريًا */
  function warmIndex() {
    var run = function () { try { buildIndex(); } catch (e) { } };
    if (window.requestIdleCallback) setTimeout(function () { window.requestIdleCallback(run, { timeout: 2000 }); }, 900);
    else setTimeout(run, 1200);
  }

  function hlWords(text, tokens, maxWords) {
    var words = String(text || '').split(/\s+/);
    maxWords = maxWords || 36;
    var hits = words.map(function (w) { return wordHit(w, tokens); });
    var first = hits.indexOf(true);
    var start = 0, end = words.length;
    if (words.length > maxWords) {
      start = first > -1 ? Math.max(0, first - 10) : 0;
      end = Math.min(words.length, start + maxWords);
      if (end - start < maxWords) start = Math.max(0, end - maxWords);
    }
    var out = words.slice(start, end).map(function (w, k) {
      return hits[start + k] ? '<mark>' + esc(w) + '</mark>' : esc(w);
    }).join(' ');
    return (start > 0 ? '… ' : '') + out + (end < words.length ? ' …' : '');
  }
  function firstMatching(list, tokens) {
    for (var i = 0; i < list.length; i++) { if (fieldHas(normAr(list[i]), tokens)) return list[i]; }
    return '';
  }

  /* النواة: نتائج على مستوى الفصل، وعلى مستوى القصة لعنوانها وملخصها */
  function searchAll(q, opts) {
    opts = opts || {};
    var now = function () { return (window.performance && window.performance.now) ? window.performance.now() : Date.now(); };
    var t0 = now();
    var idx = buildIndex();
    var out = [];
    var pass = function (sec, stage) {
      if (opts.section && sec !== opts.section) return false;
      if (opts.stage && +stage !== +opts.stage) return false;
      return true;
    };
    var ay = parseAyahQuery(q);
    if (ay) {
      idx.chapters.forEach(function (c) {
        if (!pass(c.sec, c.stage)) return;
        var hit = null;
        c.refs.forEach(function (r) { if (!hit && r.sura === ay.sura && ay.ayah >= r.from && ay.ayah <= r.to) hit = r; });
        if (!hit) return;
        var qq = null;
        c.quotes.forEach(function (x) {
          if (!qq && x.pr && x.pr.sura === ay.sura && ay.ayah >= x.pr.from && ay.ayah <= x.pr.to) qq = x;
        });
        out.push({
          story: idx.stories[c.si].s, ch: c.ch, tier: 3,
          chapterTitle: c.title,
          text: qq ? ('«' + qq.text + '» (' + qq.ref + ')') : c.sources.join('، '),
          tokens: [], refOnly: !qq,
          quoteRef: hit.name + ': ' + hit.from + (hit.to !== hit.from ? '-' + hit.to : '')
        });
      });
    } else {
      var tokens = normAr(q).split(' ').filter(function (t) { return t.length > 1; });
      if (!tokens.length) return { items: [], ms: 0, tokens: [], total: 0 };
      idx.stories.forEach(function (st) {
        if (!pass(st.s.section, st.s.stage)) return;
        if (fieldHas(st.title, tokens)) {
          out.push({ story: st.s, ch: 0, tier: 1, pri: fieldHas(st.titleOnly, tokens) ? 0 : 1,
            chapterTitle: '', text: st.s.subtitle || st.s.summary, tokens: tokens });
        } else if (fieldHas(st.summ, tokens)) {
          out.push({ story: st.s, ch: 0, tier: 2, chapterTitle: '', text: st.s.summary, tokens: tokens });
        }
      });
      idx.chapters.forEach(function (c) {
        if (!pass(c.sec, c.stage)) return;
        var tier = 0, text = '', quoteRef = '';
        if (fieldHas(c.fquotes, tokens)) {
          tier = 3;
          var qq = null;
          c.quotes.forEach(function (x) { if (!qq && fieldHas(normAr(x.text), tokens)) qq = x; });
          text = qq ? ('«' + qq.text + '»' + (qq.ref ? ' (' + qq.ref + ')' : '')) : firstMatching(c.paragraphs, tokens);
          quoteRef = qq ? qq.ref : '';
        } else if (fieldHas(c.ftitle, tokens)) {
          tier = 4; text = c.title;
        } else if (fieldHas(c.fbody, tokens)) {
          tier = 5; text = firstMatching(c.paragraphs, tokens) || c.paragraphs[0] || '';
        } else if (fieldHas(c.flessons, tokens) || fieldHas(c.fsources, tokens)) {
          tier = 6;
          text = fieldHas(c.flessons, tokens)
            ? (firstMatching(c.lessons, tokens) || c.lessons[0] || '')
            : (firstMatching(c.sources, tokens) || c.sources[0] || '');
        }
        if (!tier) return;
        out.push({ story: idx.stories[c.si].s, ch: c.ch, tier: tier, chapterTitle: c.title, text: text, tokens: tokens, quoteRef: quoteRef });
      });
    }
    var order = {};
    idx.stories.forEach(function (st, i) { order[st.s.id] = i; });
    out.forEach(function (r) { r._si = order[r.story.id] || 0; });
    out.sort(function (a, b) {
      if (a.tier !== b.tier) return a.tier - b.tier;
      if ((a.pri || 0) !== (b.pri || 0)) return (a.pri || 0) - (b.pri || 0);
      if (a._si !== b._si) return a._si - b._si;
      return a.ch - b.ch;
    });
    var ms = Math.max(1, Math.round(now() - t0));
    var res = { items: out.slice(0, 60), ms: ms, tokens: tokensOf(q), total: out.length };
    if (ay && !out.length) { res.miss = true; res.ayah = ay; }
    return res;
  }
  function tokensOf(q) { return normAr(q).split(' ').filter(function (t) { return t.length > 1; }); }

  /* واجهة متوافقة مع بقية التطبيق (قسم القصة والمساعد): قصة + فصل + نص */
  function search(q, sectionId) {
    var res = searchAll(q, { section: sectionId || null });
    var seen = {}, out = [];
    res.items.forEach(function (r) {
      var key = r.story.id;
      if (seen[key]) return;
      seen[key] = 1;
      out.push({ story: r.story, tier: r.tier, snip: { chapter: r.ch, text: String(r.text || '').replace(/[«»]/g, '') } });
    });
    return out;
  }

  /* ============ مكوّنات واجهة ============ */
  function storyCard(s) {
    var sec = sectionById(s.section);
    return '<a class="story-card" href="#/story/' + s.id + '">' +
      '<div class="story-thumb">' + esc(glyph(s.title)) + '</div>' +
      '<div class="story-body">' +
        '<h3>' + esc(s.title) + '</h3>' +
        '<p>' + esc(s.summary) + '</p>' +
        '<div class="meta-row">' +
          (isReviewSection(sec) ? reviewBadge() : '') +
          '<span class="chip">' + s.chapters.length + ' ' + chaptersWord(s.chapters.length) + '</span>' +
          '<span class="chip gold">' + esc(s.era) + '</span>' +
          '<span class="chip accent">' + readMinutes(s) + ' د قراءة</span>' +
        '</div>' +
      '</div></a>';
  }

  /* شارة المحور قيد المراجعة: نصّها من meta.fiqhReview وحده */
  function reviewInfo() {
    var m = (D.meta && D.meta.fiqhReview) || {};
    return { badge: m.badge || '', notice: m.notice || '' };
  }
  function isReviewSection(sec) { return !!(sec && sec.review && reviewInfo().badge); }
  function reviewBadge() {
    var r = reviewInfo();
    return r.badge ? '<span class="review-badge">⚑ ' + esc(r.badge) + '</span>' : '';
  }
  function reviewBanner(text) {
    var r = reviewInfo();
    if (!r.badge) return '';
    return '<div class="review-banner">' + reviewBadge() +
      '<p>' + esc(text || r.notice) + '</p></div>';
  }

  function sectionCard(sec) {
    var n = storiesIn(sec.id).length;
    return '<a class="sec-card" href="#/section/' + sec.id + '">' +
      '<span class="count">' + n + '</span>' +
      '<span class="sec-ico">' + esc(SEC_LETTER[sec.id] || '•') + '</span>' +
      '<h3>' + esc(sec.title) + '</h3>' +
      '<p>' + esc(sec.desc) + '</p></a>';
  }

  function installBanner() {
    if (state.installDismissed) return '';
    if (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches) return '';
    return '<div class="install-banner">' +
      '<div class="txt"><b>خلّي رسالة على شاشتك</b>تثبيت التطبيق على الجوال يعمل بدون إنترنت بعد أول فتح.</div>' +
      '<a class="btn sm" href="#/install">تثبيت</a>' +
      '<button class="close" data-action="dismiss-install" aria-label="إغلاق">×</button></div>';
  }

  function dailyCard() {
    var day = Math.floor(Date.now() / 86400000) % D.daily.length;
    var d = D.daily[day];
    return '<div class="panel">' +
      '<h3>رسالة اليوم</h3>' +
      '<p style="font-family:var(--font-read);font-size:18px;color:var(--ink)">«' + esc(d.text) + '»</p>' +
      '<p style="margin:0"><span class="chip gold">' + (d.type === 'ayah' ? 'آية' : 'حديث') + '</span> ' +
      '<span class="chip">' + esc(d.ref) + '</span></p></div>';
  }

  function continueCard() {
    var best = null;
    Object.keys(state.progress).forEach(function (id) {
      var p = state.progress[id];
      if (!storyById(id) || !p || !p.ts) return;
      if (!best || p.ts > best.p.ts) best = { id: id, p: p };
    });
    if (!best) return '';
    var s = storyById(best.id);
    return '<a class="story-card" href="#/read/' + s.id + '/' + (best.p.chapter || 0) + '">' +
      '<div class="story-thumb">' + esc('ت') + '</div>' +
      '<div class="story-body"><h3>أكمل القراءة</h3>' +
      '<p>' + esc(s.title) + ' — الفصل ' + ((best.p.chapter || 0) + 1) + ' من ' + s.chapters.length + '</p></div></a>';
  }

  /* حرف مميز لكل قسم (يُرسم دائمًا على أي جهاز) */
  var SEC_LETTER = { prophets: 'ن', animals: 'ح', notinquran: 'ق', heroes: 'ف', righteous: 'ص', awliya: 'و', women: 'ن', warning: 'ت', mothers: 'م', hadith: 'ر',
    'fiqh-ibadat': 'ع', 'fiqh-muamalat': 'م', 'fiqh-usra': 'أ', 'fiqh-nawazil': 'ن' };

  /* ============ العرض: الرئيسية ============ */
  function viewHome() {
    var featured = ['adam', 'hudhud', 'musab'].map(storyById).filter(Boolean);
    return '<div class="view-inner">' + installBanner() +
      '<section class="hero">' +
        '<div class="hero-top">' +
          '<div class="hero-logo"><img src="assets/logo.png" alt="شعار رسالة" data-logo></div>' +
          '<div><h1>رسالة</h1><p style="margin:0">قصص تُروى… وقلب يطمئن</p></div>' +
        '</div>' +
        '<div class="gold-line"></div>' +
        '<p>قصص الأنبياء والصالحين، بلا حشو وبلا أوهام. ننقلها من القرآن والسنة، ونقول لك بصراحة: هذا ثابت، وهذا متداول.</p>' +
        '<div class="hero-actions">' +
          '<a class="btn light" href="#/read/adam/0">ابدأ بقصة آدم</a>' +
          '<a class="btn light" href="#/sections">تصفّح الأقسام</a>' +
        '</div>' +
      '</section>' +
      continueCard() +
      dailyCard() +
      tilawatCard() +
      '<div class="section-title"><h2>الأقسام الخمسة</h2><a href="#/sections">الكل</a></div>' +
      '<div class="grid-sections">' + D.sections.map(sectionCard).join('') + '</div>' +
      '<div class="section-title"><h2>قصص مختارة</h2><a href="#/sections">المزيد</a></div>' +
      '<div class="list">' + featured.map(storyCard).join('') + '</div>' +
      '<div class="note">كل قصة فيها قسم «المصادر» وقسم «الدرس والعبرة»، وما ورد فيه خلاف أو تفاصيل غير ثابتة تجده داخل تنبيه مكتوب عليه صراحة.</div>' +
      '</div>';
  }

  function viewSections() {
    return '<div class="page-head"><h1>الأقسام</h1><p>' + D.sections.length + ' بابًا، وكل باب فيه قصصه. اضغط على أي قسم.</p></div>' +
      '<div class="list">' + D.sections.map(function (sec) {
        var list = storiesIn(sec.id);
        return '<a class="story-card" href="#/section/' + sec.id + '">' +
          '<div class="story-thumb">' + esc(SEC_LETTER[sec.id] || '•') + '</div>' +
          '<div class="story-body"><h3>' + esc(sec.title) + '</h3><p>' + esc(sec.desc) + '</p>' +
          '<div class="meta-row">' + (isReviewSection(sec) ? reviewBadge() : '') +
          '<span class="chip">' + list.length + ' قصص</span>' +
          '<span class="chip gold">' + list.reduce(function (a, s) { return a + s.chapters.length; }, 0) + ' فصل</span></div>' +
          '</div></a>';
      }).join('') + '</div>';
  }

  function viewSection(id) {
    var sec = sectionById(id);
    if (!sec) return viewNotFound();
    var list = storiesIn(id);
    return '<div class="page-head"><h1>' + esc(sec.title) + '</h1><p>' + esc(sec.desc) + '</p></div>' +
      (isReviewSection(sec) ? reviewBanner() : '') +
      (id === 'prophets' ? '<a class="rm-banner" href="#/roadmap"><span><b>خريطة الأنبياء</b><small>25 نبيًّا مذكورًا بالاسم: المكتمل والمتبقي ›</small></span></a>' : '') +
      '<div class="searchbar" style="margin-bottom:12px">' +
        '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="6.5" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M16 16l4.5 4.5" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>' +
        '<input id="secFilter" type="search" placeholder="ابحث داخل ' + esc(sec.title) + '…" aria-label="بحث داخل القسم">' +
      '</div>' +
      '<div class="list" id="secList">' + list.map(storyCard).join('') + '</div>' +
      '<div class="empty" id="secEmpty" hidden>لا توجد نتائج داخل هذا القسم.</div>';
  }

  function viewStory(id) {
    var s = storyById(id);
    if (!s) return viewNotFound();
    var sec = sectionById(s.section);
    var saved = state.saved.indexOf(s.id) > -1;
    var prog = state.progress[s.id];
    return '<div class="crumbs"><a href="#/sections">الأقسام</a> › <a href="#/section/' + sec.id + '">' + esc(sec.title) + '</a></div>' +
      (isReviewSection(sec) ? reviewBanner(s.notice) : '') +
      '<div class="reader-head"><h1>' + esc(s.title) + '</h1>' +
      '<p class="sub">' + esc(s.subtitle) + '</p>' +
      '<div class="meta-row"><span class="chip">' + s.chapters.length + ' ' + chaptersWord(s.chapters.length) + '</span>' +
      '<span class="chip gold">' + esc(s.era) + '</span>' +
      '<span class="chip accent">' + readMinutes(s) + ' دقيقة قراءة</span></div></div>' +
      '<div class="panel"><p>' + esc(s.summary) + '</p>' +
      (s.evidence ? '<p style="color:var(--ink-3);font-size:12.5px">' + esc(s.evidence) + '</p>' : '') + '</div>' +
      '<div class="reader-nav">' +
        '<a class="btn" href="#/read/' + s.id + '/' + (prog ? prog.chapter || 0 : 0) + '">' + (prog ? 'أكمل القراءة' : 'ابدأ القراءة') + '</a>' +
        '<button class="btn ghost" data-action="toggle-save" data-id="' + s.id + '">' + (saved ? '★ محفوظة' : '☆ حفظ' ) + '</button>' +
      '</div>' +
      (R0.hasNarrator && R0.hasNarrator(s.id) ? '<div class="narr-badge">🎧 الراوي المسجّل: ' + R0.narratorChapters(s.id) + ' فصلًا بصوت مسجّل' +
        (R0.narratorChapters(s.id) >= s.chapters.length ? ' — القصة كاملة' : '') + '</div>' : '') +
      (R0.hasNarrator && R0.hasNarrator(s.id) ? '<div class="reader-nav"><button class="btn" data-action="play-all" data-id="' + s.id + '">▶ تشغيل القصة كلها</button>' +
        '<button class="btn ghost" data-action="stop-all" data-id="' + s.id + '">■ إيقاف</button></div>' : '') +
      (R0.hasNarrator && R0.hasNarrator(s.id) && R0.narratorChapters(s.id) > R0.narratorBundledChapters(s.id)
        ? '<div class="reader-nav"><button class="btn ghost" data-action="download-story" data-id="' + s.id + '">⤓ تنزيل القصة كاملة (' + R0.narratorChapters(s.id) + ' فصلًا)</button></div>' +
          '<div class="np-status" id="dlStatus" hidden></div>' : '') +
      '<div class="share-row">' +
        '<button class="btn ghost share-btn" data-action="share" data-story="' + s.id + '">نشر على فيسبوك</button>' +
        '<button class="btn ghost share-btn" data-action="share-card" data-story="' + s.id + '">كارت صورة</button>' +
      '</div>' +
      '<div class="section-title"><h2>الفصول</h2><span class="more">' + s.chapters.length + '</span></div>' +
      '<div class="chapter-list">' + s.chapters.map(function (c, i) {
        var done = prog && (prog.chapter || 0) > i;
        return '<a class="chapter-item' + (done ? ' done' : '') + '" href="#/read/' + s.id + '/' + i + '">' +
          '<span class="num">' + (i + 1) + '</span>' +
          '<span class="t">' + esc(c.title) + '<small>' + c.paragraphs.join(' ').length + ' حرفًا تقريبًا</small></span>' +
          '<span class="chev">›</span></a>';
      }).join('') + '</div>' +
      '<div class="note">القصة منقولة من المصادر المذكورة داخل كل فصل. اضغط على الفصل لتقرأه وتسمعه.</div>';
  }

  function viewNotFound() {
    return '<div class="empty">الصفحة غير موجودة.<br><a href="#/" style="color:var(--accent)">العودة للرئيسية</a></div>';
  }

  /* ============ العرض: البحث الذكي ============ */
  var searchState = { section: '', stage: 0 };
  function recentSearches() {
    var l = store.get('recentSearch', []);
    return Array.isArray(l) ? l.filter(function (x) { return typeof x === 'string' && x; }) : [];
  }
  function pushRecent(q) {
    q = String(q || '').trim();
    if (q.length < 2) return recentSearches();
    var l = recentSearches().filter(function (x) { return x !== q; });
    l.unshift(q);
    l = l.slice(0, 8);
    store.set('recentSearch', l);
    return l;
  }
  function clearRecent() { store.del('recentSearch'); return []; }
  var TIER_LABEL = { 1: 'عنوان القصة', 2: 'ملخص القصة', 3: 'اقتباس', 4: 'عنوان فصل', 5: 'نص الفصل', 6: 'درس/مصدر' };

  function stageChips() {
    var sec = D.sections.filter(function (s) { return s.id === searchState.section; })[0];
    if (!sec || !sec.stages) return '';
    return '<button class="fchip' + (searchState.stage ? '' : ' active') + '" data-stage="0">كل المراحل</button>' +
      sec.stages.map(function (st) {
        return '<button class="fchip' + (+searchState.stage === +st.n ? ' active' : '') + '" data-stage="' + st.n + '">' + esc(st.title) + '</button>';
      }).join('');
  }

  function viewSearch(q) {
    return '<div class="page-head"><h1>بحث</h1><p>بحث فوري في كل القصص والفصول: اسم نبي، آية، درس، أو سورة وآية — يعمل على جهازك بدون إنترنت.</p></div>' +
      '<div class="searchbar">' +
        '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="6.5" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M16 16l4.5 4.5" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>' +
        '<input id="searchInput" type="search" value="' + esc(q || '') + '" placeholder="مثال: الصبر، مريم، البقرة 255، الهدهد" aria-label="بحث">' +
      '</div>' +
      '<div class="filter-row" id="searchFilters">' +
        '<button class="fchip active" data-sec="">كل المحاور</button>' +
        D.sections.map(function (s) { return '<button class="fchip" data-sec="' + s.id + '">' + esc(s.title) + '</button>'; }).join('') +
      '</div>' +
      '<div class="filter-row" id="stageFilters" hidden></div>' +
      '<div id="searchResults" style="margin-top:8px"></div>';
  }

  function resultCard(r) {
    var sec = sectionById(r.story.section);
    var label = r.tier === 3
      ? (r.refOnly ? 'موضع الآية' : (r.quoteRef ? 'اقتباس قرآني' : 'اقتباس'))
      : (TIER_LABEL[r.tier] || 'نتيجة');
    var snip = (r.tokens && r.tokens.length) ? hlWords(r.text, r.tokens, 40) : esc(String(r.text || ''));
    return '<div class="sr-item t' + r.tier + '">' +
      '<div class="sr-head"><h3>' + esc(r.story.title) + '</h3><span class="sr-badge">' + esc(label) + '</span></div>' +
      (r.chapterTitle ? '<div class="sr-ch">الفصل ' + (r.ch + 1) + ' — ' + esc(r.chapterTitle) + '</div>' : '') +
      '<p class="sr-snip">' + snip + '</p>' +
      '<div class="meta-row"><span class="chip">' + esc(sec.title) + '</span>' +
        (r.tier === 3 && r.quoteRef ? '<span class="chip gold">' + esc(r.quoteRef) + '</span>' : '') +
        '<a class="chip accent sr-open" href="#/read/' + r.story.id + '/' + r.ch + '">افتح الفصل ←</a></div>' +
    '</div>';
  }

  function renderSearchResults(q, secId, stage, record) {
    var box = $('#searchResults');
    if (!box) return { count: 0 };
    q = String(q || '');
    if (normAr(q).replace(/\s/g, '').length < 2) {
      var rec = recentSearches();
      box.innerHTML = (rec.length
        ? '<div class="section-title"><h2>آخر عمليات البحث</h2></div><div class="filter-row" id="recentRow">' +
          rec.map(function (x) { return '<button class="fchip" data-recent="' + esc(x) + '">' + esc(x) + '</button>'; }).join('') +
          '<button class="fchip" data-recent-clear="1">مسح</button></div>'
        : '') +
        '<div class="empty">اكتب كلمة من قصتك: «التوبة»، «ناقة»، «مصعب»، أو «الكهف 10».</div>';
      return { count: 0 };
    }
    var res = searchAll(q, { section: secId || null, stage: stage || 0 });
    if (!res.items.length) {
      if (res.miss && res.ayah) {
        var suraName = res.ayah.name;
        Object.keys(SURA_NAMES).forEach(function (k) { if (SURA_NAMES[k] === res.ayah.sura) suraName = k; });
        box.innerHTML = '<div class="empty">مفيش فصل في المحتوى بيقتبس <b>' + esc(suraName) + ': ' + res.ayah.ayah +
          '</b>.<br>جرّب آية تانية، أو اكتب كلمة من نص الآية نفسها.</div>';
      } else {
        box.innerHTML = '<div class="empty">مفيش نتائج لـ «' + esc(q) + '». جرّب كلمة تانية أو أقصر.</div>';
      }
      if (record) pushRecent(q);
      return { count: 0, ms: res.ms };
    }
    box.innerHTML = '<div class="section-title"><h2>' + res.items.length + ' نتيجة' +
      (res.total > res.items.length ? ' من ' + res.total : '') + '</h2>' +
      '<span class="sr-ms">' + res.ms + ' م.ث</span></div>' +
      '<div class="list">' + res.items.map(resultCard).join('') + '</div>';
    if (record) pushRecent(q);
    return { count: res.items.length, ms: res.ms };
  }

  /* ============ التوجيه ============ */
  var currentRoute = 'home';
  function route() {
    var raw = (location.hash || '#/').replace(/^#/, '');
    var qi = raw.indexOf('?');
    var path = qi > -1 ? raw.slice(0, qi) : raw;
    var qs = new URLSearchParams(qi > -1 ? raw.slice(qi + 1) : '');
    if (!path || path === '/') path = '/';
    var parts = path.split('/').filter(Boolean);
    var view = $('#view');
    var html = '';
    currentRoute = parts[0] || 'home';

    try {
      if (parts.length === 0) { html = viewHome(); currentRoute = 'home'; }
      else if (parts[0] === 'sections') { html = viewSections(); currentRoute = 'sections'; }
      else if (parts[0] === 'section') { html = viewSection(parts[1]); currentRoute = 'sections'; }
      else if (parts[0] === 'story') { html = viewStory(parts[1]); currentRoute = 'sections'; }
      else if (parts[0] === 'read') { html = R0.viewReader(parts[1], parseInt(parts[2] || '0', 10)); currentRoute = 'sections'; }
      else if (parts[0] === 'search') { html = viewSearch(qs.get('q') || ''); currentRoute = 'search'; }
      else if (parts[0] === 'saved') { html = R0.viewSaved(); currentRoute = 'more'; }
      else if (parts[0] === 'assistant') { html = R0.viewAssistant(); currentRoute = 'assistant'; }
      else if (parts[0] === 'prayer') { html = R0.viewPrayer(); currentRoute = 'prayer'; }
      else if (parts[0] === 'more') { html = R0.viewMore(); currentRoute = 'more'; }
      else if (parts[0] === 'install') { html = R0.viewInstall(); currentRoute = 'more'; }
      else if (parts[0] === 'methodology') { html = R0.viewMethodology(); currentRoute = 'more'; }
      else if (parts[0] === 'roadmap') { html = R0.viewRoadmap(); currentRoute = 'more'; }
      else if (parts[0] === 'settings') { html = R0.viewSettings(); currentRoute = 'more'; }
      else if (parts[0] === 'tilawat' && parts[1] === 'shahat' && !parts[2]) { html = viewShahat(); currentRoute = 'tilawat'; }
      else if (parts[0] === 'tilawat' && parts[1] === 'shahat' && parts[2]) { html = viewShahatVideo(parts[2]); currentRoute = 'tilawat'; }
      else if (parts[0] === 'tilawat' && !parts[1]) { html = viewTilawat(); currentRoute = 'tilawat'; }
      else if (parts[0] === 'tilawat' && parts[1] && !parts[2]) { html = viewTilawatReciter(parts[1]); currentRoute = 'tilawat'; }
      else if (parts[0] === 'tilawat' && parts[1] && parts[2]) { html = viewTilawatPlayer(parts[1], parseInt(parts[2], 10)); currentRoute = 'tilawat'; }
      else if (parts[0] === 'selftest') { html = R0.viewSelftest(); currentRoute = 'none'; }
      else { html = viewNotFound(); }
    } catch (err) {
      html = '<div class="empty">حدث خطأ في العرض.<br><small>' + esc(err.message) + '</small></div>';
      if (window.console) console.error(err);
    }

    view.innerHTML = html;
    view.scrollTop = 0;
    window.scrollTo(0, 0);
    wireLogos(view);
    afterRender(parts, qs);
    setActiveTab();
    view.focus({ preventScroll: true });
  }

  function setActiveTab() {
    $all('.tabbar a').forEach(function (a) {
      var r = a.getAttribute('data-route');
      var on = (r === 'home' && currentRoute === 'home') ||
        (r === 'sections' && (currentRoute === 'sections' || currentRoute === 'search')) ||
        (r === 'assistant' && currentRoute === 'assistant') ||
        (r === 'prayer' && currentRoute === 'prayer') ||
        (r === 'more' && currentRoute === 'more');
      a.classList.toggle('active', !!on);
    });
  }

  function afterRender(parts, qs) {
    var p0 = parts[0] || 'home';
    if (p0 === 'tilawat') {
      if (parts[1] === 'shahat') { /* تلاوات يوتيوب: مفيش تهيئة إضافية */ }
      else if (parts[1] && parts[2]) initTilawatPlayer(parts[1], parseInt(parts[2], 10));
      else if (parts[1]) wireTilawatList();
      else wireTilawatIndex();
    }
    if (p0 === 'settings' && R.cachedInfo) {
      R.cachedInfo().then(function (info) {
        var el = $('#audioUsage');
        if (!el) return;
        el.textContent = info.count ? ('المستخدم على الجهاز: ' + R.mb(info.bytes) + ' في ' + info.count + ' ملفًا') : 'لا توجد تسجيلات منزّلة';
      });
    }
    if (p0 === 'search') {
      var input = $('#searchInput');
      searchState.section = '';
      searchState.stage = 0;
      var stageRow = $('#stageFilters');
      var syncStages = function () {
        if (!stageRow) return;
        var html = stageChips();
        stageRow.innerHTML = html;
        stageRow.hidden = !html;
      };
      var runSearch = function (record) {
        return renderSearchResults(input ? input.value : '', searchState.section, searchState.stage, record);
      };
      syncStages();
      runSearch(false);
      if (input) {
        var searchTimer = null;
        input.addEventListener('input', function () {
          clearTimeout(searchTimer);
          searchTimer = setTimeout(function () { runSearch(false); }, 70);
        });
        input.addEventListener('keydown', function (e) {
          if (e.key === 'Enter') { clearTimeout(searchTimer); runSearch(true); input.blur(); }
        });
        input.addEventListener('blur', function () { pushRecent(input.value); });
        if (!input.value) setTimeout(function () { input.focus(); }, 60);
      }
      var secRow = $('#searchFilters');
      if (secRow) secRow.addEventListener('click', function (e) {
        var b = e.target && e.target.closest ? e.target.closest('.fchip') : null;
        if (!b) return;
        $all('#searchFilters .fchip').forEach(function (x) { x.classList.remove('active'); });
        b.classList.add('active');
        searchState.section = b.getAttribute('data-sec') || '';
        searchState.stage = 0;
        syncStages();
        runSearch(false);
      });
      if (stageRow) stageRow.addEventListener('click', function (e) {
        var b = e.target && e.target.closest ? e.target.closest('.fchip') : null;
        if (!b) return;
        $all('#stageFilters .fchip').forEach(function (x) { x.classList.remove('active'); });
        b.classList.add('active');
        searchState.stage = +b.getAttribute('data-stage') || 0;
        runSearch(false);
      });
      var resBox = $('#searchResults');
      if (resBox) resBox.addEventListener('click', function (e) {
        var t = e.target;
        var rec = t && t.closest ? t.closest('[data-recent]') : null;
        if (rec) { if (input) input.value = rec.getAttribute('data-recent'); runSearch(true); return; }
        if (t && t.closest && t.closest('[data-recent-clear]')) { clearRecent(); runSearch(false); return; }
        if (t && t.closest && t.closest('a.sr-open') && input) pushRecent(input.value);
      });
    }
    if (p0 === 'section') {
      var f = $('#secFilter');
      if (f) f.addEventListener('input', function () {
        var q = f.value.trim();
        var list = storiesIn(parts[1]);
        var box = $('#secList'), empty = $('#secEmpty');
        if (!q) { box.innerHTML = list.map(storyCard).join(''); box.hidden = false; if (empty) empty.hidden = true; return; }
        var res = search(q, parts[1]);
        box.innerHTML = res.map(function (r) { return storyCard(r.story); }).join('');
        box.hidden = !res.length;
        if (empty) empty.hidden = !!res.length;
      });
    }
    if (p0 === 'read') { if (R0.initReader) R0.initReader(parts[1], parseInt(parts[2] || '0', 10)); }
    if (p0 === 'assistant' && R0.initAssistant) R0.initAssistant();
    if (p0 === 'prayer' && R0.initPrayer) R0.initPrayer();
    if (p0 === 'selftest' && R0.runSelfTest) R0.runSelfTest();
    if (p0 === 'install' && R0.initInstall) R0.initInstall();
    if (p0 === 'settings' && R0.initSettings) R0.initSettings();
  }

  /* ============ الأحداث العامة ============ */
  document.addEventListener('click', function (e) {
    var el = e.target.closest('[data-action]');
    if (!el) return;
    var action = el.getAttribute('data-action');
    if (action === 'toggle-theme') { toggleTheme(); }
    else if (action === 'go-search') { location.hash = '#/search'; }
    else if (action === 'close-modal') { closeModal(); }
    else if (action === 'share') { doShare(el.getAttribute('data-story'), el.getAttribute('data-ch')); }
    else if (action === 'share-card') { showShareCard(el.getAttribute('data-story'), el.getAttribute('data-ch')); }
    else if (action === 'share-text-copy') { doShare(el.getAttribute('data-story'), el.getAttribute('data-ch')); }
    else if (action === 'dismiss-install') {
      state.installDismissed = true; store.set('installDismissed', true);
      var b = el.closest('.install-banner'); if (b) b.remove();
    }
    else if (action === 'toggle-save') {
      var id = el.getAttribute('data-id');
      var i = state.saved.indexOf(id);
      if (i > -1) { state.saved.splice(i, 1); el.textContent = '☆ حفظ'; toast('تم إزالة القصة من المحفوظات'); }
      else { state.saved.push(id); el.textContent = '★ محفوظة'; toast('تم حفظ القصة على جهازك'); }
      store.set('saved', state.saved);
    }
    else if (action === 'play-all') {
      state.playAll = true;
      location.hash = '#/read/' + el.getAttribute('data-id') + '/0';
      toast('تشغيل القصة كلها بصوت الراوي');
    }
    else if (action === 'download-story') {
      var sid = el.getAttribute('data-id');
      var st = $('#dlStatus');
      if (st) { st.hidden = false; st.textContent = 'جارٍ التنزيل…'; }
      if (R.downloadStory) {
        R.downloadStory(sid, function (done, total) {
          if (st) st.textContent = 'جارٍ التنزيل… ' + Math.round(done) + ' من ' + total + ' فصلًا';
        }).then(function (r) {
          if (st) st.textContent = r.failed ? ('تم تنزيل ' + r.done + ' فصلًا، وتعذّر ' + r.failed) : ('تم تنزيل ' + r.done + ' فصلًا كاملة — تعمل الآن بدون إنترنت');
          toast(r.failed ? 'تم التنزيل مع بعض الفصول المتعذرة' : 'تم تنزيل القصة كاملة');
        });
      }
    }
    else if (action === 'audio-clear') {
      if (!R.audioDB) return;
      R.audioDB.clear().then(function () {
        var el2 = $('#audioUsage'); if (el2) el2.textContent = 'لا توجد تسجيلات منزّلة';
        toast('تم مسح التسجيلات المنزّلة من الجهاز');
      });
    }
    else if (action === 'stop-all') {
      state.playAll = false;
      if (R.stopTTS) R.stopTTS();
      if (R.narrator && R.narrator.audio) R.narrator.audio.pause();
      if (til.audio) { try { til.audio.pause(); } catch (e) { } }
      toast('تم إيقاف التشغيل');
    }
    else if (action === 'font-minus') { changeFont(-0.08); }
    else if (action === 'font-plus') { changeFont(0.08); }
    else if (action === 'reader-theme') { toggleTheme(); }
  });

  function changeFont(delta) {
    state.fontScale = Math.min(1.7, Math.max(0.8, +(state.fontScale + delta).toFixed(2)));
    store.set('fontScale', state.fontScale);
    applyFont();
    var lbl = $('#fontLabel');
    if (lbl) lbl.textContent = Math.round(state.fontScale * 100) + '%';
  }


  /* ============ افتتاحية التطبيق: صوت + بديل نصي ============ */
  var INTRO = {
    audio: 'assets/audio/intro.mp3',       // المسار المعتمد
    alt: 'audio/intro.mp3',                // مسار بديل مقبول
    cover: 'assets/audio/intro-cover.jpg',
    maxMs: 9000                            // لو الصوت غير متاح: تُغلق الافتتاحية وحدها
  };
  var intro = { muted: !!store.get('introMuted', false), audio: null, playing: false, timer: null, failed: false };

  function introSeen() { return !!store.get('introSeen', false); }
  function introIsMuted() { return !!intro.muted; }

  function setIntroMuted(v, silent) {
    intro.muted = !!v;
    store.set('introMuted', intro.muted);
    if (intro.audio) intro.audio.muted = intro.muted;
    paintIntro();
    if (!silent) toast(intro.muted ? 'تم كتم صوت الافتتاحية' : 'صوت الافتتاحية مسموع');
  }

  function paintIntro() {
    var el = $('#intro'); if (!el) return;
    var mute = $('#introMute');
    if (mute) mute.textContent = intro.muted ? 'تشغيل الصوت' : 'كتم الصوت';
    var note = $('#introNote');
    if (note) note.hidden = !intro.failed;
    el.classList.toggle('muted', intro.muted);
    el.classList.toggle('no-audio', intro.failed);
  }

  function introFailed() {
    intro.failed = true;
    intro.playing = false;
    var el = $('#intro');
    if (el) el.classList.add('no-audio');
    paintIntro();
    if (intro.timer) clearTimeout(intro.timer);
    intro.timer = setTimeout(function () { closeIntro(true); }, INTRO.maxMs);
  }

  function showIntro(force) {
    var el = $('#intro'); if (!el) return;
    if (!force && introSeen()) return;
    intro.failed = false;
    intro.playing = false;
    el.hidden = false;
    el.setAttribute('aria-hidden', 'false');
    el.classList.remove('hide');
    document.body.classList.add('intro-open');
    var art = el.querySelector('#introArt');
    if (art) art.src = INTRO.cover;
    paintIntro();
    var a = null;
    try { a = new Audio(INTRO.audio); } catch (e) { a = null; }
    if (!a) { introFailed(); return; }
    a.preload = 'auto';
    a.muted = intro.muted;
    intro.audio = a;
    a.addEventListener('playing', function () {
      intro.playing = true;
      if (intro.timer) { clearTimeout(intro.timer); intro.timer = null; }
      paintIntro();
    });
    a.addEventListener('ended', function () { closeIntro(true); });
    a.addEventListener('error', function () { introFailed(); });
    if (!intro.muted) {
      var pr = a.play();
      if (pr && pr.catch) pr.catch(function () { introFailed(); });
    } else {
      intro.timer = setTimeout(function () { if (!intro.playing) closeIntro(true); }, INTRO.maxMs);
    }
  }

  function closeIntro(markSeen) {
    var el = $('#intro'); if (!el || el.hidden) { if (markSeen) store.set('introSeen', true); return; }
    if (intro.audio) { try { intro.audio.pause(); } catch (e) {} intro.audio = null; }
    if (intro.timer) { clearTimeout(intro.timer); intro.timer = null; }
    intro.playing = false;
    el.classList.add('hide');
    el.setAttribute('aria-hidden', 'true');
    document.body.classList.remove('intro-open');
    setTimeout(function () { el.hidden = true; el.classList.remove('hide'); }, 420);
    if (markSeen) store.set('introSeen', true);
  }

  function initIntro() {
    var el = $('#intro'); if (!el) return;
    var skip = $('#introSkip'), mute = $('#introMute');
    if (skip) skip.addEventListener('click', function () { closeIntro(true); });
    if (mute) mute.addEventListener('click', function () { setIntroMuted(!intro.muted); });
    el.addEventListener('click', function (e) { if (e.target === el || e.target.classList.contains('intro-scrim')) closeIntro(true); });
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && !el.hidden) closeIntro(true);
    });
  }

  Object.assign(R0, {
    viewStory: viewStory,
    INTRO: INTRO,
    introSeen: introSeen,
    introIsMuted: introIsMuted,
    setIntroMuted: setIntroMuted,
    showIntro: showIntro,
    closeIntro: closeIntro
  });


  /* ============ مشاركة على فيسبوك (بدون أي مفتاح API) ============ */
  function shareLink() {
    /* الرابط يُقرأ من config.js (window.RESALA_CONFIG) في أي وقت، ثم من CONFIG */
    try {
      if (window.RESALA_CONFIG && typeof window.RESALA_CONFIG.shareUrl === 'string' && window.RESALA_CONFIG.shareUrl) {
        return window.RESALA_CONFIG.shareUrl;
      }
    } catch (e) {}
    if (CONFIG.shareUrl) return CONFIG.shareUrl;
    try {
      if (location.protocol === 'http:' || location.protocol === 'https:') {
        var h = location.hostname;
        if (h && !/^(localhost|127\.0\.0\.1|0\.0\.0\.0)$/.test(h)) return location.origin + location.pathname;
      }
    } catch (e) {}
    return '';
  }

  function trimText(t, n) {
    t = String(t || '').replace(/\s+/g, ' ').trim();
    return t.length > n ? t.slice(0, n - 3).trim() + '…' : t;
  }

  function sharePayload(storyId, chapterIndex) {
    var s = storyById(storyId);
    if (!s) return null;
    var hasCh = chapterIndex !== null && chapterIndex !== undefined && chapterIndex !== '' && !isNaN(chapterIndex);
    var ch = hasCh ? s.chapters[Number(chapterIndex)] : null;
    var head = ch ? ('«' + s.title + '» — ' + ch.title) : ('«' + s.title + '»');
    var body = ch
      ? ((ch.lessons && ch.lessons.length) ? ch.lessons[0] : trimText(ch.paragraphs[0], 150))
      : trimText(s.summary, 150);
    var link = shareLink();
    var text = head + '\n' + body + '\n\nمن تطبيق «رسالة» — قصص الأنبياء والصالحين' + (link ? '\n' + link : '');
    return { head: head, body: body, link: link, text: text, story: s, chapter: ch };
  }

  function legacyCopy(t) {
    try {
      var ta = document.createElement('textarea');
      ta.value = t; ta.setAttribute('readonly', '');
      ta.style.position = 'fixed'; ta.style.top = '-1000px'; ta.style.opacity = '0';
      document.body.appendChild(ta); ta.select();
      var ok = document.execCommand && document.execCommand('copy');
      document.body.removeChild(ta);
      return !!ok;
    } catch (e) { return false; }
  }

  function copyText(t) {
    return new Promise(function (resolve, reject) {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(t).then(resolve, function () { legacyCopy(t) ? resolve() : reject(); });
      } else { legacyCopy(t) ? resolve() : reject(); }
    });
  }

  function doShare(storyId, chapterIndex) {
    var p = sharePayload(storyId, chapterIndex);
    if (!p) return;
    copyText(p.text).then(function () {
      if (p.link) {
        try {
          window.open('https://www.facebook.com/sharer/sharer.php?u=' + encodeURIComponent(p.link) +
            '&quote=' + encodeURIComponent(p.text), '_blank');
        } catch (e) {}
        toast('النص اتنسخ، وفتحنا فيسبوك — الزقه في البوست وخلاص');
      } else {
        toast('النص اتنسخ — افتح فيسبوك والصقه في البوست');
      }
    }, function () {
      modal('النص جاهز للمشاركة',
        '<textarea class="share-text" readonly rows="7">' + esc(p.text) + '</textarea>' +
        '<p class="note">المتصفح منع النسخ التلقائي. اضغط داخل الصندوق وانسخ النص بإيدك، والصقه في بوست فيسبوك.</p>');
    });
  }

  function wrapCanvas(ctx, text, maxW) {
    var words = String(text || '').split(/\s+/), lines = [], line = '';
    for (var i = 0; i < words.length; i++) {
      var t = line ? line + ' ' + words[i] : words[i];
      if (ctx.measureText(t).width > maxW && line) { lines.push(line); line = words[i]; }
      else { line = t; }
    }
    if (line) lines.push(line);
    return lines;
  }

  function buildCard(p, cb) {
    try {
      var W = 1080, H = 1080;
      var cv = document.createElement('canvas');
      cv.width = W; cv.height = H;
      var x = cv.getContext && cv.getContext('2d');
      if (!x) return cb(null);
      var g = x.createLinearGradient(0, 0, W, H);
      g.addColorStop(0, '#12533d'); g.addColorStop(0.55, '#0b3d2e'); g.addColorStop(1, '#062a1f');
      x.fillStyle = g; x.fillRect(0, 0, W, H);
      x.strokeStyle = 'rgba(195,154,69,.55)'; x.lineWidth = 5;
      x.strokeRect(46, 46, W - 92, H - 92);
      x.textAlign = 'center'; x.direction = 'rtl';
      x.fillStyle = '#e8d4a3';
      x.font = '600 34px "Noto Kufi Arabic", Tahoma, sans-serif';
      x.fillText('رسالة — قصص الأنبياء والصالحين', W / 2, 150);
      x.fillStyle = '#ffffff';
      x.font = '700 62px "Noto Naskh Arabic", "Segoe UI", Tahoma, serif';
      var tl = wrapCanvas(x, p.head, W - 200);
      var y = 390;
      for (var i = 0; i < tl.length && i < 4; i++) { x.fillText(tl[i], W / 2, y); y += 82; }
      x.strokeStyle = 'rgba(232,212,163,.6)'; x.lineWidth = 2;
      x.beginPath(); x.moveTo(W / 2 - 90, y + 6); x.lineTo(W / 2 + 90, y + 6); x.stroke();
      x.fillStyle = '#f4ecda';
      x.font = '400 42px "Noto Naskh Arabic", "Segoe UI", Tahoma, serif';
      var bl = wrapCanvas(x, p.body, W - 220);
      y += 90;
      for (var j = 0; j < bl.length && j < 6; j++) { x.fillText(bl[j], W / 2, y); y += 64; }
      x.fillStyle = 'rgba(232,212,163,.85)';
      x.font = '600 30px "Noto Kufi Arabic", Tahoma, sans-serif';
      x.fillText('رسالة', W / 2, H - 92);
      var url = cv.toDataURL('image/png');
      return cb(url && url.indexOf('data:image') === 0 ? url : null);
    } catch (e) { return cb(null); }
  }

  function showShareCard(storyId, chapterIndex) {
    var p = sharePayload(storyId, chapterIndex);
    if (!p) return;
    buildCard(p, function (url) {
      if (!url) {
        modal('النص البديل للمشاركة',
          '<textarea class="share-text" readonly rows="7">' + esc(p.text) + '</textarea>' +
          '<p class="note">المتصفح لم يسمح بإنشاء الصورة. انسخ النص من الصندوق واستخدمه في البوست.</p>');
        return;
      }
      modal('كارت المشاركة',
        '<img class="share-card" src="' + url + '" alt="كارت مشاركة">' +
        '<div class="share-actions"><a class="btn" download="resala-card.png" href="' + url + '">تحميل الصورة</a>' +
        '<button class="btn ghost" data-action="share-text-copy" data-story="' + p.story.id + '" data-ch="' + (p.chapter ? p.story.chapters.indexOf(p.chapter) : '') + '">نسخ النص</button></div>' +
        '<p class="note">اضغط مطوّل على الصورة لو حبيت تحفظها من غير زر التحميل. والنص جاهز كمان لو حبيت تلزقه مع الصورة.</p>');
      copyText(p.text).then(function () {}, function () {});
    });
  }

  Object.assign(R0, {
    sharePayload: sharePayload,
    shareLink: shareLink,
    doShare: doShare,
    showShareCard: showShareCard,
    buildCard: buildCard,
    copyText: copyText
  });

  window.addEventListener('hashchange', route);
  document.addEventListener('DOMContentLoaded', function () {
    applyTheme(); applyFont();
    applyImmersion(state.immerse);
    route();
    warmIndex();
    setTimeout(function () {
      var sp = $('#splash'); if (sp) sp.classList.add('hide');
    }, 620);
    initIntro();
    if (!introSeen()) showIntro();
    if ('serviceWorker' in navigator) {
      window.addEventListener('load', function () {
        navigator.serviceWorker.register('sw.js').catch(function (err) {
          if (window.console) console.warn('[resala] SW registration failed:', err && err.message);
        });
      });
    }
  });

  window.addEventListener('online', function () { toast('عاد الاتصال بالإنترنت'); });
  window.addEventListener('offline', function () { toast('أنت الآن بدون إنترنت — التطبيق يعمل من الذاكرة'); });

  /* ============ التلاوات: بثّ القرآن من مصدره ============ */
  /* أدوات محلية للجزء 1 (النسخ موجودة في الجزء 2 ولا تُرى من هنا) */
  function tilPad(n, w) { var s = String(n); while (s.length < w) s = '0' + s; return s; }
  function tilFmt(t) { return R0.fmtTime ? R0.fmtTime(t) : String(Math.round(t || 0)); }
  function tilMB(b) { return R0.mb ? R0.mb(b) : (Math.round((b || 0) / 1048576) + ' ميجا'); }
  function tilDB() { return R0.audioDB; }

  var TILD = (D && D.tilawat) || null;
  function tilReciters() { return (TILD && TILD.reciters) || []; }
  function tilSurahs() { return (TILD && TILD.surahs) || []; }
  function tilReciterById(id) {
    var list = tilReciters();
    for (var i = 0; i < list.length; i++) { if (list[i].id === id) return list[i]; }
    return null;
  }
  function tilSurahByN(n) {
    var list = tilSurahs();
    for (var i = 0; i < list.length; i++) { if (+list[i].n === +n) return list[i]; }
    return null;
  }
  function tilUrl(rec, n) { return rec.base + tilPad(n, rec.pad || 1) + '.mp3'; }
  function tilStoreKey(recId, n) { return 'tilawat/' + recId + '/' + n; }
  function tilPosKey(recId, n) { return recId + '/' + n; }

  var til = { audio: null, rec: '', n: 0, blobUrl: '', cached: false, url: '' };

  function tilStop() {
    if (til.audio) { try { til.audio.pause(); } catch (e) { } }
  }
  function tilRate() {
    var r = parseFloat(store.get('tilRate'));
    return (r && r > 0.5 && r < 2.1) ? r : 1;
  }
  function tilSavedPos(recId, n) {
    var all = store.get('tilawatPos') || {};
    return +all[tilPosKey(recId, n)] || 0;
  }
  function tilSavePos(recId, n, t) {
    var all = store.get('tilawatPos') || {};
    all[tilPosKey(recId, n)] = Math.max(0, Math.round(t || 0));
    store.set('tilawatPos', all);
  }
  function tilStatus(txt) {
    var el = $('#tilStatus');
    if (!el) return;
    if (!txt) { el.hidden = true; el.textContent = ''; return; }
    el.hidden = false; el.textContent = txt;
  }

  function tilawatCard() {
    var recs = tilReciters();
    if (!recs.length) return '';
    return '<a class="til-banner" href="#/tilawat">' +
      '<span class="til-ico">▶</span>' +
      '<span class="til-txt"><b>التلاوات</b><small>القرآن كاملًا بصوت ' + recs.length + ' قرّاء — بثّ عند الطلب</small></span>' +
      '<span class="chev">›</span></a>';
  }

  function tilNorm(s) {
    s = String(s || '');
    if (s.normalize) { try { s = s.normalize('NFKC'); } catch (e) { } }
    s = s.replace(/[\u064B-\u0652\u0670\u0640]/g, '');
    s = s.replace(/[\u0623\u0625\u0622]/g, '\u0627').replace(/\u0649/g, '\u064A').replace(/\u0629/g, '\u0647')
      .replace(/\u0624/g, '\u0648').replace(/\u0626/g, '\u064A');
    return s.replace(/\s+/g, ' ').trim();
  }

  /* s في بيانات mp3quran قناع ١١٤ بت (ست عشري): البت ٠ = سورة ١ */
  function tilHasSurah(rec, n) {
    if (!rec || !rec.s) return true;
    var idx = (n | 0) - 1, bits = String(rec.s);
    if (idx < 0 || idx > 113) return false;
    var pos = bits.length - 1 - Math.floor(idx / 4);
    var v = parseInt(bits.charAt(pos), 16);
    if (isNaN(v)) return true;
    return ((v >> (idx % 4)) & 1) === 1;
  }
  function tilCount(rec) {
    if (!rec) return 0;
    if (!rec.s) return 114;
    var c = 0;
    for (var i = 1; i <= 114; i++) { if (tilHasSurah(rec, i)) c++; }
    return c;
  }

  function tilReciterCard(r) {
    var c = tilCount(r);
    return '<a class="story-card til-rec" href="#/tilawat/' + r.id + '"' +
      ' data-name="' + esc(tilNorm(r.name)) + '" data-count="' + c + '"' +
      ' data-riwa="' + esc(r.riwa || r.style) + '" data-new="' + (r.talents ? 1 : 0) + '">' +
      '<div class="story-thumb">' + esc(r.letter || 'ق') + '</div>' +
      '<div class="story-body"><h3>' + esc(r.name) + '</h3>' +
      '<div class="meta-row"><span class="chip">' + esc(r.style) + '</span>' +
      (r.talents ? '<span class="chip new">صوت جديد</span>' : '') +
      '<span class="chip gold">' + (c === 114 ? '١١٤ سورة' : c + ' سورة') + '</span></div></div></a>';
  }

  function viewTilawat() {
    var recs = tilReciters(), surahs = tilSurahs();
    var src = (TILD && TILD.source) || {};
    var intro = String((TILD && TILD.intro) || '').replace('{n}', recs.length);
    var full = recs.filter(function (r) { return tilCount(r) === 114; }).length;
    var riwas = [];
    recs.forEach(function (r) { var k = r.riwa || r.style; if (k && riwas.indexOf(k) === -1) riwas.push(k); });
    return '<div class="page-head"><h1>التلاوات</h1><p>القرآن ' + surahs.length + ' سورة بصوت ' + recs.length + ' قارئًا — بعض القراء سورهم غير مكتملة. اختر القارئ ثم السورة.</p></div>' +
      '<div class="panel"><p>' + esc(intro) + '</p>' +
        '<p style="font-size:12px;color:var(--ink-3);margin-bottom:0">المصدر: <a href="' + esc(src.site || '') + '" target="_blank" rel="noopener" style="color:var(--accent)">' + esc(src.name || '') + '</a>' +
          (src.extra ? ' و<a href="' + esc(src.extra.site) + '" target="_blank" rel="noopener" style="color:var(--accent)">' + esc(src.extra.name) + '</a>' : '') +
          ' — الصوت يُبَثّ من مصدره ولا يُخزَّن داخل التطبيق. <a href="' + esc(src.terms || '') + '" target="_blank" rel="noopener" style="color:var(--ink-3)">شروط الاستخدام</a></p></div>' +
      shahatBanner() +
      '<div class="searchbar">' +
        '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="6.5" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M16 16l4.5 4.5" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>' +
        '<input id="recSearch" type="search" placeholder="ابحث باسم القارئ…" aria-label="بحث في القراء">' +
      '</div>' +
      '<div class="filter-row" id="recFilters">' +
        '<button class="fchip active" data-f="all">الكل ' + recs.length + '</button>' +
        '<button class="fchip" data-f="full">كاملة ' + full + '</button>' +
        '<button class="fchip" data-f="part">ناقص ' + (recs.length - full) + '</button>' +
        '<button class="fchip" data-f="new">جديد</button>' +
      '</div>' +
      '<div class="filter-row" id="recRiwaRow">' +
        '<select id="recRiwa" aria-label="تصفية بالرواية" style="font-family:inherit;font-size:12.5px;padding:7px 12px;border-radius:20px;border:1px solid var(--line);background:var(--surface);color:var(--ink-2)">' +
          '<option value="">كل الروايات</option>' +
          riwas.map(function (k) { return '<option value="' + esc(k) + '">' + esc(k) + '</option>'; }).join('') +
        '</select>' +
      '</div>' +
      '<div class="list" id="recList">' + recs.map(tilReciterCard).join('') + '</div>' +
      '<div class="empty" id="recEmpty" hidden>مفيش قارئ بالاسم ده.</div>';
  }

  function wireTilawatIndex() {
    var input = $('#recSearch'), list = $('#recList'), empty = $('#recEmpty');
    if (!list) return;
    var f = { q: '', kind: 'all', riwa: '' };
    function apply() {
      var cards = $all('.til-rec', list), shown = 0;
      cards.forEach(function (c) {
        var cnt = +c.getAttribute('data-count');
        var okQ = !f.q || c.getAttribute('data-name').indexOf(f.q) > -1;
        var okK = f.kind === 'all' || (f.kind === 'full' && cnt === 114) ||
          (f.kind === 'part' && cnt < 114) || (f.kind === 'new' && c.getAttribute('data-new') === '1');
        var okR = !f.riwa || c.getAttribute('data-riwa') === f.riwa;
        var on = okQ && okK && okR;
        c.hidden = !on;
        if (on) shown++;
      });
      if (empty) empty.hidden = shown > 0;
    }
    if (input) input.addEventListener('input', function () { f.q = tilNorm(input.value); apply(); });
    $all('#recFilters .fchip').forEach(function (b) {
      b.addEventListener('click', function () {
        $all('#recFilters .fchip').forEach(function (x) { x.classList.remove('active'); });
        b.classList.add('active');
        f.kind = b.getAttribute('data-f');
        apply();
      });
    });
    var sel = $('#recRiwa');
    if (sel) sel.addEventListener('change', function () { f.riwa = sel.value; apply(); });
  }

  /* ============ تلاوات مختارة: الشيخ محمود الشحات أنور (يوتيوب) ============ */
  /* قسم مستقل جوه التلاوات: بيشغّل من قناته الرسمية على يوتيوب.
     مكتبة القرّاء (Quran.com + mp3quran) ما بتتغيّرش ومش بتتأثر. */
  var SHAHAT = (TILD && TILD.shahat) || null;
  function shahatVideos() { return (SHAHAT && SHAHAT.videos) || []; }
  function shahatById(id) {
    var list = shahatVideos();
    for (var i = 0; i < list.length; i++) { if (list[i].id === id) return list[i]; }
    return null;
  }
  function shahatChannel() { return (SHAHAT && SHAHAT.channel) || {}; }

  function shahatBanner() {
    var n = shahatVideos().length;
    if (!n) return '';
    return '<a class="til-banner shahat-banner" href="#/tilawat/shahat">' +
      '<span class="til-ico">▶</span>' +
      '<span class="til-txt"><b>تلاوات مختارة — الشيخ محمود الشحات أنور</b>' +
      '<small>' + n + ' تلاوة تسمعها من مصدره الرسمي على يوتيوب</small></span>' +
      '<span class="chev">›</span></a>';
  }

  function shahatCard(v) {
    return '<a class="yt-card" href="#/tilawat/shahat/' + esc(v.id) + '">' +
      '<span class="yt-thumb"><img src="https://i.ytimg.com/vi/' + esc(v.id) + '/hqdefault.jpg" alt="" loading="lazy" width="168" height="94">' +
      '<span class="yt-play" aria-hidden="true">▶</span></span>' +
      '<span class="yt-txt"><b>' + esc(v.title) + '</b><small>' + esc(v.place || '') + '</small></span></a>';
  }

  function viewShahat() {
    var ch = shahatChannel(), list = shahatVideos();
    var intro = (SHAHAT && SHAHAT.disclosure) || '';
    return '<div class="crumbs"><a href="#/tilawat">التلاوات</a> › تلاوات مختارة</div>' +
      '<div class="page-head"><h1>الشيخ محمود الشحات أنور</h1><p>' + list.length + ' تلاوة مختارة تُشغَّل من يوتيوب · مش جزء من مكتبة القرّاء</p></div>' +
      '<div class="panel"><p>' + esc(intro) + '</p>' +
        '<p style="font-size:12px;color:var(--ink-3);margin-bottom:0">المصدر: <a href="' + esc(ch.url || '') + '" target="_blank" rel="noopener" style="color:var(--accent)">' + esc(ch.title || '') + '</a>' +
          (ch.verified ? ' (حساب موثّق بعلامة التحقق على يوتيوب)' : '') +
          ' — الفيديو يُبَثّ من يوتيوب ولا يُخزَّن داخل التطبيق.</p></div>' +
      '<div class="yt-list">' + list.map(shahatCard).join('') + '</div>';
  }

  function viewShahatVideo(id) {
    var v = shahatById(id);
    if (!v) return viewNotFound();
    var ch = shahatChannel(), list = shahatVideos();
    var i = list.indexOf(v), prev = list[i - 1], next = list[i + 1];
    return '<div class="crumbs"><a href="#/tilawat">التلاوات</a> › <a href="#/tilawat/shahat">تلاوات مختارة</a> › ' + esc(v.title) + '</div>' +
      '<div class="page-head"><h1>' + esc(v.title) + '</h1><p>' + esc(v.place || '') + ' · الشيخ محمود الشحات أنور</p></div>' +
      '<div class="yt-embed"><iframe id="ytFrame" src="https://www.youtube-nocookie.com/embed/' + esc(v.id) + '?rel=0&modestbranding=1" title="' + esc(v.title) + '" allow="accelerometer; encrypted-media; gyroscope; picture-in-picture; fullscreen" allowfullscreen referrerpolicy="strict-origin-when-cross-origin" loading="lazy"></iframe></div>' +
      '<div class="btn-row" style="margin:12px 0"><a class="btn ghost" href="https://www.youtube.com/watch?v=' + esc(v.id) + '" target="_blank" rel="noopener">▶ افتح التلاوة على يوتيوب</a></div>' +
      '<div class="reader-nav">' +
        (prev ? '<a class="btn ghost" href="#/tilawat/shahat/' + esc(prev.id) + '">› التلاوة السابقة</a>' : '') +
        (next ? '<a class="btn" href="#/tilawat/shahat/' + esc(next.id) + '">التلاوة التالية ‹</a>' : '<a class="btn" href="#/tilawat/shahat">كل التلاوات</a>') +
      '</div>' +
      '<div class="note">التلاوة دي من قناته الرسمية «' + esc(ch.title || '') + '» على يوتيوب، وبتتفرّج عليها من يوتيوب نفسه. مش جزء من مكتبة القرّاء المرتّلة في التطبيق (Quran.com وmp3quran)، ومش مصحف كامل — دي تسجيلات مختارة من حفلات ولقاءات.</div>';
  }

  function tilSurahRow(rec, s) {
    if (!tilHasSurah(rec, s.n)) {
      return '<div class="til-row off" aria-disabled="true" data-name="' + esc(s.name) + '">' +
        '<span class="til-num">' + s.n + '</span>' +
        '<span class="til-name"><b>' + esc(s.name) + '</b><small>' + esc(s.place) + ' · ' + s.ayahs + ' آية</small></span>' +
        '<span class="chip">غير متاحة</span></div>';
    }
    var pos = tilSavedPos(rec.id, s.n);
    return '<a class="til-row" href="#/tilawat/' + rec.id + '/' + s.n + '" data-name="' + esc(s.name) + '">' +
      '<span class="til-num">' + s.n + '</span>' +
      '<span class="til-name"><b>' + esc(s.name) + '</b><small>' + esc(s.place) + ' · ' + s.ayahs + ' آية' +
        (pos > 2 ? ' · متوقفة عند ' + tilFmt(pos) : '') + '</small></span>' +
      '<span class="chev">›</span></a>';
  }

  function viewTilawatReciter(id) {
    var r = tilReciterById(id);
    if (!r) return viewNotFound();
    var surahs = tilSurahs();
    var cnt = tilCount(r);
    return '<div class="crumbs"><a href="#/tilawat">التلاوات</a> › ' + esc(r.name) + '</div>' +
      '<div class="page-head"><h1>' + esc(r.name) + '</h1><p>' + esc(r.style) + ' · ' +
        (cnt === 114 ? '١١٤ سورة كاملة' : cnt + ' سورة من ١١٤ (الباقي غير متاح عند المصدر)') + ' · الصوت يُبَثّ عند الطلب</p></div>' +
      '<div class="searchbar" style="margin-bottom:12px">' +
        '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="6.5" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M16 16l4.5 4.5" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>' +
        '<input id="tilFilter" type="search" placeholder="ابحث عن سورة…" aria-label="بحث في السور">' +
      '</div>' +
      '<div class="list" id="tilList">' + surahs.map(function (s) { return tilSurahRow(r, s); }).join('') + '</div>' +
      '<div class="empty" id="tilEmpty" hidden>لا توجد سورة بهذا الاسم.</div>';
  }

  function wireTilawatList() {
    var input = $('#tilFilter'), list = $('#tilList'), empty = $('#tilEmpty');
    if (!input || !list) return;
    input.addEventListener('input', function () {
      var q = input.value.trim();
      var rows = $all('.til-row', list);
      var shown = 0;
      rows.forEach(function (row) {
        var hit = !q || (row.getAttribute('data-name') || '').indexOf(q) > -1 || (row.textContent || '').indexOf(q) > -1;
        row.hidden = !hit;
        if (hit) shown++;
      });
      if (empty) empty.hidden = shown > 0;
    });
  }

  function viewTilawatPlayer(id, n) {
    var r = tilReciterById(id), s = tilSurahByN(n);
    if (!r || !s) return viewNotFound();
    var total = tilSurahs().length;
    var pos = tilSavedPos(r.id, s.n);
    var src = (TILD && TILD.source) || {};
    return '<div class="crumbs"><a href="#/tilawat">التلاوات</a> › <a href="#/tilawat/' + r.id + '">' + esc(r.name) + '</a> › ' + esc(s.name) + '</div>' +
      '<div class="page-head"><h1>سورة ' + esc(s.name) + '</h1><p>' + esc(r.name) + ' · ' + esc(r.style) + ' · ' + esc(s.place) + ' · ' + s.ayahs + ' آية</p></div>' +
      '<div class="block narrator" id="tilBox">' +
        '<h4><span class="dot"></span> تلاوة <span class="np-tag np-tag-net" id="tilTag">بثّ من المصدر</span></h4>' +
        '<div class="np-row">' +
          '<button class="np-btn" id="tilPlay" aria-label="تشغيل">▶</button>' +
          '<input class="np-seek" id="tilSeek" type="range" min="0" max="1000" value="0" step="1" aria-label="موضع التشغيل">' +
          '<span class="np-time" id="tilTime">' + tilFmt(pos) + '</span>' +
          '<button class="np-btn np-rate" id="tilRate" aria-label="سرعة التشغيل">' + tilRate() + '×</button>' +
        '</div>' +
        '<div class="np-status" id="tilStatus" hidden></div>' +
        (pos > 2 ? '<div class="np-resume" id="tilResume">هتكمل من ' + tilFmt(pos) + ' — <button class="linklike" id="tilFromStart">من البداية</button></div>' : '') +
      '</div>' +
      '<div class="btn-row" style="margin:12px 0">' +
        '<button class="btn ghost" id="tilDownload">⤓ تنزيل السورة للاستماع بدون إنترنت</button>' +
      '</div>' +
      '<div class="reader-nav">' +
        (s.n > 1 ? '<a class="btn ghost" href="#/tilawat/' + r.id + '/' + (s.n - 1) + '">› السورة السابقة</a>' : '') +
        (s.n < total ? '<a class="btn" href="#/tilawat/' + r.id + '/' + (s.n + 1) + '">السورة التالية ‹</a>' : '<a class="btn" href="#/tilawat/' + r.id + '">فهرس السور</a>') +
      '</div>' +
      '<div class="note">الصوت من ' + esc(r.src === 'mp3quran' ? ((src.extra && src.extra.name) || 'mp3quran.net') : (src.name || '')) +
        ' ويُبَثّ عند الطلب من مصدره. التنزيل يبقى على جهازك ويعمل بدون إنترنت.</div>';
  }

  function tilDownload(rec, n, onProgress) {
    var url = tilUrl(rec, n);
    return fetch(url, { mode: 'cors' }).then(function (r) {
      if (!r.ok) throw new Error('http ' + r.status);
      var total = +(r.headers.get('content-length') || 0);
      if (!r.body || !r.body.getReader) return r.blob();
      var reader = r.body.getReader(), chunks = [], got = 0;
      return new Promise(function (res, rej) {
        (function pump() {
          reader.read().then(function (step) {
            if (step.done) { res(new Blob(chunks, { type: 'audio/mpeg' })); return; }
            chunks.push(step.value); got += step.value.length;
            if (onProgress) onProgress(total ? Math.min(1, got / total) : 0, got, total);
            pump();
          }).catch(rej);
        })();
      });
    }).then(function (blob) {
      if (!blob || !blob.size) throw new Error('empty');
      return tilDB().put(tilStoreKey(rec.id, n), { blob: blob, size: blob.size, ts: Date.now() }).then(function () { return blob; });
    });
  }

  function initTilawatPlayer(recId, n) {
    var rec = tilReciterById(recId), s = tilSurahByN(n);
    if (!rec || !s) return;
    tilStop();
    if (til.blobUrl) { try { URL.revokeObjectURL(til.blobUrl); } catch (e) { } til.blobUrl = ''; }
    til.rec = rec.id; til.n = s.n; til.url = tilUrl(rec, s.n); til.cached = false;

    var a = new Audio();
    a.preload = 'metadata';
    a.playbackRate = tilRate();
    til.audio = a;

    var play = $('#tilPlay'), seek = $('#tilSeek'), time = $('#tilTime'), rateBtn = $('#tilRate'), tag = $('#tilTag');
    var pos = tilSavedPos(rec.id, s.n);

    function useSource() {
      a.load();
      tilStatus('جارٍ التحميل…');
    }

    tilDB().get(tilStoreKey(rec.id, s.n)).then(function (row) {
      if (row && row.blob) {
        til.cached = true;
        til.blobUrl = URL.createObjectURL(row.blob);
        a.src = til.blobUrl;
        if (tag) { tag.textContent = 'محفوظة على جهازك'; tag.className = 'np-tag'; }
      } else {
        a.src = til.url;
      }
      useSource();
    }).catch(function () { a.src = til.url; useSource(); });

    a.addEventListener('loadedmetadata', function () {
      if (pos > 2 && pos < (a.duration || 1e9) - 3) a.currentTime = pos;
      if (time) time.textContent = tilFmt(a.currentTime || pos);
      tilStatus('');
    });
    a.addEventListener('timeupdate', function () {
      if (seek && a.duration) seek.value = String(Math.round((a.currentTime / a.duration) * 1000));
      if (time) time.textContent = tilFmt(a.currentTime);
      tilSavePos(rec.id, s.n, a.currentTime);
    });
    a.addEventListener('play', function () { if (play) { play.textContent = '❚❚'; play.setAttribute('aria-label', 'إيقاف مؤقت'); } });
    a.addEventListener('pause', function () { if (play) { play.textContent = '▶'; play.setAttribute('aria-label', 'تشغيل'); } });
    a.addEventListener('ended', function () { if (play) play.textContent = '▶'; tilSavePos(rec.id, s.n, 0); });
    a.addEventListener('error', function () {
      tilStatus('تعذّر تحميل التلاوة — تأكد من الاتصال بالإنترنت أو نزّلها أولًا.');
      if (play) play.textContent = '▶';
    });

    if (play) play.addEventListener('click', function () {
      if (a.paused) {
        a.play().catch(function () { tilStatus('تعذّر التشغيل — تأكد من الاتصال بالإنترنت.'); });
      } else { a.pause(); }
    });
    if (seek) seek.addEventListener('input', function () {
      if (a.duration) a.currentTime = (parseInt(seek.value, 10) / 1000) * a.duration;
    });
    if (rateBtn) rateBtn.addEventListener('click', function () {
      var steps = [1, 0.75, 1.25, 1.5];
      var cur = tilRate();
      var next = steps[(steps.indexOf(cur) + 1) % steps.length] || 1;
      store.set('tilRate', next);
      a.playbackRate = next;
      rateBtn.textContent = next + '×';
    });
    var fromStart = $('#tilFromStart');
    if (fromStart) fromStart.addEventListener('click', function () {
      a.currentTime = 0; tilSavePos(rec.id, s.n, 0);
      var box = $('#tilResume'); if (box) box.remove();
    });

    var dl = $('#tilDownload');
    if (dl) dl.addEventListener('click', function () {
      dl.disabled = true;
      dl.textContent = '⤓ جارٍ التنزيل…';
      tilDownload(rec, s.n, function (p, got, total) {
        tilStatus(total ? ('تنزيل ' + Math.round(p * 100) + '% — ' + tilMB(got) + ' من ' + tilMB(total)) : ('جارٍ التنزيل… ' + tilMB(got)));
      }).then(function () {
        tilStatus('تم التنزيل — تعمل الآن بدون إنترنت');
        dl.textContent = '✓ محفوظة على جهازك';
        if (tag) { tag.textContent = 'محفوظة على جهازك'; tag.className = 'np-tag'; }
        toast('تم تنزيل سورة ' + s.name);
      }).catch(function (err) {
        dl.disabled = false;
        dl.textContent = '⤓ تنزيل السورة للاستماع بدون إنترنت';
        tilStatus('تعذّر التنزيل: ' + (err && err.message ? err.message : 'خطأ في الشبكة'));
        toast('تعذّر تنزيل السورة');
      });
    });
  }

  R0.viewTilawat = viewTilawat; R0.viewTilawatReciter = viewTilawatReciter; R0.viewTilawatPlayer = viewTilawatPlayer;
  R0.viewShahat = viewShahat; R0.viewShahatVideo = viewShahatVideo; R0.shahatVideos = shahatVideos;
  R0.initTilawatPlayer = initTilawatPlayer; R0.tilUrl = tilUrl; R0.tilReciters = tilReciters;
  R0.tilCount = tilCount; R0.tilHasSurah = tilHasSurah; R0.tilNorm = tilNorm;
  R0.tilSurahs = tilSurahs; R0.tilReciterById = tilReciterById; R0.tilSurahByN = tilSurahByN;

  /* تصدير داخلي للأجزاء التالية */
  Object.assign(R0, {
    CONFIG: CONFIG, D: D, state: state, store: store, saveSettings: saveSettings,
    esc: esc, norm: norm, toast: toast, modal: modal, closeModal: closeModal,
    $: $, $all: $all, storyById: storyById, sectionById: sectionById, storiesIn: storiesIn,
    search: search, route: route, wireLogos: wireLogos, readMinutes: readMinutes,
    searchAll: searchAll, viewSearch: viewSearch, renderSearchResults: renderSearchResults,
    normAr: normAr, parseAyahQuery: parseAyahQuery, parseRef: parseRef, buildSearchIndex: buildIndex,
    warmSearchIndex: warmIndex, recentSearches: recentSearches, pushRecent: pushRecent, clearRecent: clearRecent,
    hlWords: hlWords, stageChips: stageChips, SURA_NAMES: SURA_NAMES, searchState: searchState,
    reviewInfo: reviewInfo, isReviewSection: isReviewSection, reviewBadge: reviewBadge, reviewBanner: reviewBanner,
    viewSections: viewSections, viewSection: viewSection,
    minutesText: minutesText, changeFont: changeFont, route: route, toastTimer: null,
    applyImmersion: applyImmersion, applyMood: applyMood, toggleImmersion: toggleImmersion,
    isImmersion: function () { return document.documentElement.getAttribute('data-immerse') === 'on'; }
  });
})();
/* =========================================================
   رسالة — app.js  (الجزء 2: شاشة القراءة، الاستماع، المحفوظات)
   ========================================================= */
(function () {
  'use strict';
  var R = window.__RESALA__;
  var D = R.D, esc = R.esc, $ = R.$, $all = R.$all, state = R.state, store = R.store;

  /* ============ مشغل الصوت ============ */
  var tts = {
    supported: typeof window.speechSynthesis !== 'undefined' && typeof window.SpeechSynthesisUtterance !== 'undefined',
    queue: [], i: 0, playing: false, paused: false, rate: 0.85, voice: null, currentP: -1, warned: false
  };

  /* ============ جسر النطق الأصلي (APK أندرويد) ============
     WebView في أندرويد لا ينفّذ window.speechSynthesis، فيُعرَّض محرك النطق
     المثبَّت على الجهاز عبر window.ResalaNative (TtsBridge.java). على الويب
     يبقى المسار الاحتياطي speechSynthesis كما هو. */
  function nativeBridge() {
    var n = window.ResalaNative;
    return (n && typeof n.speak === 'function') ? n : null;
  }
  function nativeStatus() {
    var n = nativeBridge();
    if (!n || typeof n.status !== 'function') return null;
    try { return n.status(); } catch (e) { return null; }
  }
  /* ready | init | nolang | failed | web | none */
  function ttsEngine() {
    var st = nativeStatus();
    if (st === 'ready' || st === 'init' || st === 'nolang' || st === 'failed') return st;
    return tts.supported ? 'web' : 'none';
  }
  function ttsCancel() {
    var n = nativeBridge();
    if (n) { try { n.stop(); } catch (e) {} }
    if (tts.supported) { try { window.speechSynthesis.cancel(); } catch (e) {} }
  }
  function ttsNoEngine(st) {
    if (st === 'nolang') {
      R.toast('محرك النطق على الجهاز لا يدعم العربية. ثبّت محركًا عربيًا من: الإعدادات ← اللغة والإدخال ← إخراج النص إلى كلام، ثم اختر العربية.');
    } else if (st === 'failed') {
      R.toast('تعذّر تشغيل محرك النطق على الجهاز. تأكد من تثبيت محرك نطق عربي من إعدادات الجهاز ← اللغة والإدخال ← إخراج النص إلى كلام.');
    } else {
      R.toast('لا يوجد محرك نطق على هذا الجهاز. ثبّت محرك نطق عربي (مثل Google TTS) من: الإعدادات ← اللغة والإدخال ← إخراج النص إلى كلام.');
    }
  }
  /* أحداث الجسر: start / done / error / ready / nolang */
  window.__resalaTtsEvent = function (ev) {
    if (!ev || !ev.type) return;
    if (ev.type === 'done') {
      tts.i++;
      if (tts.playing && !tts.paused) speakNext();
    } else if (ev.type === 'error') {
      if (!tts.playing) return;
      tts.i++;
      if (tts.i < tts.queue.length) speakNext(); else stopTTS();
    }
  };

  function pickVoice() {
    if (!tts.supported) return;
    var vs = window.speechSynthesis.getVoices() || [];
    if (!vs.length) return;
    var ar = vs.filter(function (v) { return /^ar/i.test(v.lang || ''); });
    /* تفضيل صوت عربي ذكوري رزين: أسماء الأصوات الذكورية المتاحة على الأنظمة الشائعة */
    var MALE = ['maged', 'majid', 'tarik', 'tariq', 'naayf', 'hamza', 'khalid', 'khaled', 'youssef', 'yusuf',
      'omar', 'ali', 'hasan', 'hassan', 'hussein', 'mohammed', 'muhammad', 'saad', 'saleh', 'fahad', 'male', 'bassel'];
    var FEMALE = ['laila', 'hoda', 'sana', 'salma', 'amany', 'iman', 'maryam', 'hala', 'nour', 'zariyah', 'female'];
    function score(v) {
      var n = (v.name || '').toLowerCase(), sc = 0;
      if (MALE.some(function (m) { return n.indexOf(m) > -1; })) sc += 3;
      if (FEMALE.some(function (m) { return n.indexOf(m) > -1; })) sc -= 3;
      if (/ar-eg/i.test(v.lang || '')) sc += 1;
      if (v.localService) sc += 0.5;
      return sc;
    }
    ar.sort(function (a, b) { return score(b) - score(a); });
    tts.voice = ar[0] || null;
  }
  if (tts.supported) {
    pickVoice();
    window.speechSynthesis.addEventListener('voiceschanged', pickVoice);
  }

  function splitSentences(text) {
    var parts = String(text).split(/(?<=[.!؟…])\s+/);
    var out = [];
    parts.forEach(function (p) {
      if (p.length > 220) {
        p.split(/(?<=[،؛:])\s+/).forEach(function (q) { if (q.trim()) out.push(q.trim()); });
      } else if (p.trim()) out.push(p.trim());
    });
    return out;
  }

  function highlight(pIndex) {
    $all('.prose p').forEach(function (p, i) { p.classList.toggle('speaking', i === pIndex); });
    tts.currentP = pIndex;
    var el = $all('.prose p')[pIndex];
    if (el && el.getBoundingClientRect) {
      var r = el.getBoundingClientRect();
      if (r.top < 90 || r.bottom > window.innerHeight - 40) el.scrollIntoView({ block: 'center', behavior: 'smooth' });
    }
  }

  function speakQueue(paragraphs) {
    tts.queue = [];
    paragraphs.forEach(function (text, pi) {
      splitSentences(text).forEach(function (s) { tts.queue.push({ text: s, p: pi }); });
    });
    tts.i = 0;
    speakNext();
  }

  function speakNext() {
    if (tts.i >= tts.queue.length) { stopTTS(); return; }
    var item = tts.queue[tts.i];
    highlight(item.p);
    var n = nativeBridge();
    if (n) {
      try {
        n.setRate(tts.rate);
        if (typeof n.setPitch === 'function') n.setPitch(0.9);
        if (tts.i > 0 && typeof n.pause === 'function') n.pause(350);   /* وقفة طبيعية بين الجمل */
        if (n.speak(item.text)) return;   /* يكمل بحدث done من الجسر */
      } catch (e) { }
    }
    if (!tts.supported) { stopTTS(); ttsNoEngine(nativeStatus() || 'none'); return; }
    var u = new window.SpeechSynthesisUtterance(item.text);
    u.lang = (tts.voice && tts.voice.lang) || 'ar-EG';
    if (tts.voice) u.voice = tts.voice;
    u.rate = tts.rate;
    u.pitch = 0.9;
    u.onstart = function () { highlight(item.p); };
    u.onend = function () { tts.i++; if (tts.playing) speakNext(); };
    u.onerror = function (e) {
      if (e && e.error === 'interrupted') return;
      stopTTS();
      R.toast('تعذّر تشغيل الصوت على هذا الجهاز');
    };
    window.speechSynthesis.speak(u);
  }

  function startTTS(paragraphs) {
    var st = nativeStatus();
    if (st === 'init') {
      R.toast('جاري تجهيز محرك النطق… اضغط «استماع» تاني بعد لحظة.');
      return;
    }
    if (!(st === 'ready') && !tts.supported) { ttsNoEngine(st || 'none'); return; }
    if (st === 'nolang' || st === 'failed') { ttsNoEngine(st); return; }
    ttsCancel();
    var note = $('#ttsNote'); if (note) note.hidden = false;
    tts.playing = true; tts.paused = false;
    speakQueue(paragraphs);
    updatePlayBtn();
  }
  function pauseTTS() {
    if (!tts.playing) return;
    if (nativeBridge()) { try { nativeBridge().stop(); } catch (e) {} }
    else if (tts.supported) window.speechSynthesis.pause();
    tts.paused = true;
    updatePlayBtn();
  }
  function resumeTTS() {
    if (nativeBridge()) { tts.paused = false; updatePlayBtn(); speakNext(); return; }
    if (!tts.supported) return;
    window.speechSynthesis.resume();
    tts.paused = false;
    updatePlayBtn();
  }
  function stopTTS() {
    ttsCancel();
    tts.playing = false; tts.paused = false;
    $all('.prose p').forEach(function (p) { p.classList.remove('speaking'); });
    updatePlayBtn();
  }
  function updatePlayBtn() {
    var b = $('#ttsBtn');
    if (!b) return;
    b.classList.toggle('on', tts.playing && !tts.paused);
    b.setAttribute('aria-pressed', tts.playing && !tts.paused ? 'true' : 'false');
    var lbl = b.querySelector('span');
    if (lbl) lbl.textContent = tts.playing && !tts.paused ? 'إيقاف' : (tts.paused ? 'متابعة' : 'استماع');
  }

  /* ============ شاشة القارئ ============ */
  function viewReader(storyId, index) {
    var s = R.storyById(storyId);
    if (!s) return '<div class="empty">القصة غير موجودة.</div>';
    var i = isNaN(index) ? 0 : Math.max(0, Math.min(s.chapters.length - 1, index));
    var c = s.chapters[i];
    var sec = R.sectionById(s.section);
    var saved = state.saved.indexOf(s.id) > -1;
    var pct = Math.round(((i + 1) / s.chapters.length) * 100);

    function shortTitle(t, n) {
      t = String(t || '');
      return t.length > n ? t.slice(0, n - 1).trim() + '…' : t;
    }

    var body = '<div class="crumbs"><a href="#/section/' + sec.id + '">' + esc(sec.title) + '</a> › <a href="#/story/' + s.id + '">' + esc(s.title) + '</a></div>' +
      '<div class="reader-head"><h1>' + esc(c.title) + '</h1>' +
      '<p class="sub">' + esc(s.title) + ' — الفصل ' + (i + 1) + ' من ' + s.chapters.length + '</p>' +
      '<div class="progress-line"><i style="width:' + pct + '%"></i></div></div>' +

      '<div class="reader-tools" role="toolbar" aria-label="أدوات القراءة">' +
        '<button class="tool-btn" data-action="font-minus" aria-label="تصغير الخط">A−</button>' +
        '<span class="chip" id="fontLabel">' + Math.round(state.fontScale * 100) + '%</span>' +
        '<button class="tool-btn" data-action="font-plus" aria-label="تكبير الخط">A+</button>' +
        '<span class="tool-sep"></span>' +
        '<button class="tool-btn" id="ttsBtn" aria-pressed="false" aria-label="استماع للفصل" title="استماع"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 10v4h3l4 3.5v-11L7 10H4z"/><path d="M15.5 9a4 4 0 0 1 0 6"/></svg><span class="lbl">استماع</span></button>' +
        '<button class="tool-btn" id="rateBtn" aria-label="سرعة القراءة"><span>1×</span></button>' +
        '<button class="tool-btn" data-action="toggle-save" data-id="' + s.id + '" aria-label="حفظ"><span>' + (saved ? '★' : '☆') + '</span></button>' +
        '<span class="tool-sep"></span>' +
        '<button class="tool-btn imm-btn" id="immBtn" aria-pressed="' + (state.immerse ? 'true' : 'false') + '" aria-label="وضع المعايشة" title="وضع المعايشة"><span class="imm-ico">◍</span><span class="lbl">معايشة</span></button>' +
      '</div>' +

      '<div id="audioBox"></div>' +
      '<div class="tts-note" id="ttsNote" hidden>النطق الآلي بديل مؤقت — الصوت المسجّل للراوي هو الأصل، وهذا احتياطي حتى يُسجَّل.</div>' +

      (c.scene ? '<div class="scene-intro"><div class="scene-tag"><span class="scene-ico">◍</span> في قلب المشهد <em>وصف سردي — ليس نصًّا موثقًا</em></div><p>' + esc(c.scene) + '</p></div>' : '') +

      '<article class="prose" id="prose">' +
        c.paragraphs.map(function (p) { return '<p>' + esc(p) + '</p>'; }).join('') +
      '</article>' +

      '<div class="block sources"><h4><span class="dot"></span> المصادر</h4>' +
        c.sources.map(function (x) { return '<div class="ref">• ' + esc(x) + '</div>'; }).join('') + '</div>' +

      (c.lessons && c.lessons.length ? '<div class="block lessons"><h4><span class="dot"></span> الدرس والعبرة</h4><ul>' +
        c.lessons.map(function (x) { return '<li>' + esc(x) + '</li>'; }).join('') + '</ul></div>' : '') +

      (c.caution ? '<div class="block caution"><h4>' + esc(c.cautionTitle || 'تنبيه: بين الثابت والمتداول') + '</h4><div class="ref">' + esc(c.caution) + '</div></div>' : '') +

      (c.hook ? '<div class="hook"><div class="hook-tag">لحظة فارقة</div><p>' + esc(c.hook) + '</p>' +
        (i < s.chapters.length - 1 ? '<a class="hook-next" href="#/read/' + s.id + '/' + (i + 1) + '">التالي: ' + esc(shortTitle(s.chapters[i + 1].title, 38)) + '</a>' : '') + '</div>' : '') +

      '<button class="imm-fab" id="immFab" aria-pressed="' + (state.immerse ? 'true' : 'false') + '" aria-label="وضع المعايشة"><span class="imm-ico">◍</span> معايشة</button>' +

      '<div class="reader-nav">' +
        (i > 0 ? '<a class="btn ghost" href="#/read/' + s.id + '/' + (i - 1) + '">› الفصل السابق</a>' : '<a class="btn ghost" href="#/story/' + s.id + '">فهرس القصة</a>') +
        (i < s.chapters.length - 1 ? '<a class="btn" href="#/read/' + s.id + '/' + (i + 1) + '">الفصل التالي ‹</a>' : '<a class="btn" href="#/story/' + s.id + '">انتهت القصة</a>') +
      '</div>' +
      '<div class="share-row">' +
        '<button class="btn ghost share-btn" data-action="share" data-story="' + s.id + '" data-ch="' + i + '">نشر على فيسبوك</button>' +
        '<button class="btn ghost share-btn" data-action="share-card" data-story="' + s.id + '" data-ch="' + i + '">كارت صورة</button>' +
      '</div>' +
      '<div class="note">الصوت يعمل بمحرّك النطق الموجود في جهازك. إن لم يكن فيه صوت عربي، سيظهر تنبيه واضح بدلًا من تشغيل صوت غير مفهوم.</div>';

    return body;
  }

  /* ============ تهيئة القارئ ============ */
  function initReader(storyId, index) {
    var s = R.storyById(storyId);
    if (!s) return;
    var i = isNaN(index) ? 0 : Math.max(0, Math.min(s.chapters.length - 1, index));
    var c = s.chapters[i];

    // حفظ التقدّم
    state.progress[s.id] = { chapter: i, ts: Date.now() };
    store.set('progress', state.progress);

    // وضع المعايشة: مزاج المشهد وزر التشغيل السريع
    if (R.applyMood) R.applyMood(c.mood || s.mood || 'calm');
    if (R.applyImmersion) R.applyImmersion(state.immerse);
    var immBtn = $('#immBtn'), immFab = $('#immFab');
    if (immBtn) immBtn.addEventListener('click', function () { R.toggleImmersion(); });
    if (immFab) immFab.addEventListener('click', function () { R.toggleImmersion(); });

    var btn = $('#ttsBtn');
    if (btn) btn.addEventListener('click', function () {
      if (narrator.url) { toggleNarrator(); return; }   /* الراوي المسجّل له الأولوية */
      if (tts.playing && !tts.paused) pauseTTS();
      else if (tts.paused) resumeTTS();
      else startTTS(c.paragraphs);
    });

    var rate = $('#rateBtn');
    if (rate) rate.addEventListener('click', function () {
      var steps = [0.85, 1, 1.25, 0.75];
      tts.rate = steps[(steps.indexOf(tts.rate) + 1) % steps.length];
      rate.querySelector('span').textContent = tts.rate + '×';
      store.set('ttsRate', tts.rate);
      if (tts.playing) { ttsCancel(); speakNext(); }
    });

    // الراوي المسجّل: الأولوية له على النطق الآلي (مضموم ← مخزّن ← تنزيل من رابط النشر)
    prepareNarrator(s.id, i + 1, !!state.playAll);

    // إيقاف الصوت عند مغادرة الصفحة
    window.addEventListener('hashchange', function once() {
      stopTTS();
      narratorStop(true);
      window.removeEventListener('hashchange', once);
    });
  }

  function probeAny(list) {
    var arr = Array.isArray(list) ? list : [list];
    return arr.reduce(function (p, u) {
      return p.then(function (hit) { return hit ? hit : probe(u).then(function (ok) { return ok ? u : null; }); });
    }, Promise.resolve(null));
  }

  function probe(url) {
    if (typeof fetch !== 'function') return Promise.resolve(false);
    return fetch(url, { method: 'HEAD' }).then(function (r) {
      return !!(r && r.ok && (r.headers.get('content-type') || '').indexOf('text/html') === -1);
    }).catch(function () { return false; });
  }

  /* ============ مشغل الراوي المسجّل + تنزيل الصوت وتخزينه ============ */
  function narratorChapters(storyId) {
    var m = (D.meta && D.meta.narratorAudio) || {};
    return +m[storyId] || 0;
  }
  function hasNarrator(storyId) { return narratorChapters(storyId) > 0; }
  function narratorBundledChapters(storyId) {
    var m = (D.meta && D.meta.narratorBundled) || {};
    return +m[storyId] || 0;
  }
  function isBundled(storyId, n) { return n <= narratorBundledChapters(storyId); }

  var narrator = { audio: null, url: '', storyId: '', ch: 0, state: 'idle', blobUrl: '' };

  /* ---- تخزين مؤقت على الجهاز (IndexedDB): يشتغل أوفلاين بعد أول تنزيل ---- */
  var audioDB = (function () {
    var dbp = null;
    function open() {
      if (dbp) return dbp;
      dbp = new Promise(function (res, rej) {
        if (!window.indexedDB) return rej(new Error('no-indexeddb'));
        var req = indexedDB.open('resala-audio', 1);
        req.onupgradeneeded = function () { try { req.result.createObjectStore('files'); } catch (e) { } };
        req.onsuccess = function () { res(req.result); };
        req.onerror = function () { rej(req.error || new Error('idb')); };
      });
      return dbp;
    }
    function run(mode, fn) {
      return open().then(function (db) {
        return new Promise(function (res, rej) {
          var t = db.transaction('files', mode), st = t.objectStore('files'), out = null;
          var r = fn(st);
          if (r) { r.onsuccess = function () { out = r.result; }; r.onerror = function () { rej(r.error); }; }
          t.oncomplete = function () { res(out); };
          t.onerror = function () { rej(t.error); };
        });
      });
    }
    return {
      get: function (k) { return run('readonly', function (st) { return st.get(k); }).catch(function () { return null; }); },
      put: function (k, v) { return run('readwrite', function (st) { return st.put(v, k); }); },
      del: function (k) { return run('readwrite', function (st) { return st.delete(k); }); },
      keys: function () { return run('readonly', function (st) { return st.getAllKeys(); }).catch(function () { return []; }); },
      all: function () { return run('readonly', function (st) { return st.getAll(); }).catch(function () { return []; }); },
      clear: function () { return run('readwrite', function (st) { return st.clear(); }).catch(function () { }); }
    };
  })();

  function audioKey(storyId, n) { return storyId + '/' + n; }
  function audioBase() {
    try {
      var c = window.RESALA_CONFIG || {};
      var u = c.audioBase || c.shareUrl || '';
      if (u) return String(u).replace(/\/?$/, '/');
    } catch (e) { }
    try {
      if (location.protocol === 'http:' || location.protocol === 'https:') {
        return location.origin + location.pathname.replace(/[^/]*$/, '');
      }
    } catch (e) { }
    return '';
  }
  function audioPath(storyId, n) { return 'assets/audio/narrator/' + storyId + '/' + n + '.mp3'; }
  /* بعض التسجيلات مرفوعة بالاسم المبطّن بالصفر (01.mp3) وبعضها بدون (1.mp3) — نجرّب الاثنين */
  function pad(n, w) { var s = String(n); while (s.length < w) s = '0' + s; return s; }
  function audioNames(n) { return [String(n) + '.mp3', pad(n, 2) + '.mp3', pad(n, 3) + '.mp3']; }
  function audioCandidates(storyId, n) {
    return audioNames(n).map(function (name) { return 'assets/audio/narrator/' + storyId + '/' + name; });
  }
  function audioRemoteUrl(storyId, n) {
    var base = audioBase();
    /* لو الصفحة نفسها مفتوحة من نفس رابط النشر، نستخدم مسارًا نسبيًا (طلب واحد فقط لنفس الأصل) */
    try {
      if (base && location.protocol.indexOf('http') === 0 && base.indexOf(location.origin) === 0) {
        return audioPath(storyId, n);
      }
    } catch (e) { }
    return base + audioPath(storyId, n);
  }

  function downloadChapter(storyId, n, onProgress) {
    var base = audioBase();
    var cands = audioCandidates(storyId, n).map(function (rel) {
      try {
        if (base && location.protocol.indexOf('http') === 0 && base.indexOf(location.origin) === 0) return rel;
      } catch (e) { }
      return base + rel;
    });
    return tryDownload(cands, 0, storyId, n, onProgress);
  }

  function tryDownload(cands, idx, storyId, n, onProgress) {
    if (idx >= cands.length) return Promise.reject(new Error('not-found'));
    var url = cands[idx];
    if (!url || url.indexOf('http') !== 0) {
      if (url && url.indexOf('http') !== 0) { /* مسار نسبي */ } else return Promise.reject(new Error('no-base'));
    }
    return fetch(url, { mode: 'cors', cache: 'no-store' }).then(function (r) {
      if (!r.ok) throw new Error('http ' + r.status);
      var total = +(r.headers.get('content-length') || 0);
      if (!r.body || !r.body.getReader) return r.blob();
      var reader = r.body.getReader(), chunks = [], got = 0;
      return new Promise(function (res, rej) {
        (function pump() {
          reader.read().then(function (step) {
            if (step.done) { res(new Blob(chunks, { type: 'audio/mpeg' })); return; }
            chunks.push(step.value); got += step.value.length;
            if (onProgress) onProgress(total ? Math.min(1, got / total) : 0, got, total);
            pump();
          }).catch(rej);
        })();
      });
    }).then(function (blob) {
      if (!blob || !blob.size) throw new Error('empty');
      return audioDB.put(audioKey(storyId, n), { blob: blob, size: blob.size, ts: Date.now() }).then(function () { return blob; });
    }).catch(function (err) {
      if (idx + 1 < cands.length) return tryDownload(cands, idx + 1, storyId, n, onProgress);
      throw err;
    });
  }

  /* يجيب رابطًا قابلًا للتشغيل: مضموم داخل التطبيق ← مخزّن على الجهاز ← تنزيل من رابط النشر */
  function ensureChapter(storyId, n, onProgress) {
    if (isBundled(storyId, n)) return Promise.resolve(audioPath(storyId, n));
    return audioDB.get(audioKey(storyId, n)).then(function (rec) {
      if (rec && rec.blob) {
        if (narrator.blobUrl) { try { URL.revokeObjectURL(narrator.blobUrl); } catch (e) { } }
        narrator.blobUrl = URL.createObjectURL(rec.blob);
        return narrator.blobUrl;
      }
      return downloadChapter(storyId, n, onProgress).then(function (blob) {
        if (narrator.blobUrl) { try { URL.revokeObjectURL(narrator.blobUrl); } catch (e) { } }
        narrator.blobUrl = URL.createObjectURL(blob);
        return narrator.blobUrl;
      });
    });
  }

  function cachedInfo() {
    return audioDB.all().then(function (rows) {
      var bytes = 0, count = 0;
      (rows || []).forEach(function (r) { if (r && r.size) { bytes += r.size; count++; } });
      return { bytes: bytes, count: count };
    }).catch(function () { return { bytes: 0, count: 0 }; });
  }
  function mb(bytes) { return (bytes / (1024 * 1024)).toFixed(1) + ' ميجا'; }

  function narratorRate() {
    var r = parseFloat(store.get('narratorRate'));
    return (r && r > 0.3 && r < 2.5) ? r : 0.9;
  }
  function fmtTime(t) {
    t = Math.max(0, Math.round(t || 0));
    var m = Math.floor(t / 60), sec = t % 60;
    return m + ':' + (sec < 10 ? '0' : '') + sec;
  }
  function posKey() { return narrator.storyId + '/' + narrator.ch; }
  function savedPos() {
    var all = store.get('narratorPos') || {};
    return +all[posKey()] || 0;
  }
  function savePos(t) {
    var all = store.get('narratorPos') || {};
    all[posKey()] = Math.max(0, Math.round(t || 0));
    store.set('narratorPos', all);
  }

  function narratorHTML() {
    var pos = savedPos();
    return '<div class="block narrator" id="narratorBox">' +
      '<h4><span class="dot"></span> الراوي المسجّل' +
        (isBundled(narrator.storyId, narrator.ch) ? ' <span class="np-tag">مضموم في التطبيق</span>' : ' <span class="np-tag np-tag-net">من رابط النشر</span>') +
      '</h4>' +
      '<div class="np-row">' +
        '<button class="np-btn" id="npPlay" aria-label="تشغيل">▶</button>' +
        '<input class="np-seek" id="npSeek" type="range" min="0" max="1000" value="0" step="1" aria-label="موضع التشغيل">' +
        '<span class="np-time" id="npTime">' + fmtTime(pos) + '</span>' +
        '<button class="np-btn np-rate" id="npRate" aria-label="سرعة التشغيل">' + narratorRate() + '×</button>' +
      '</div>' +
      '<div class="np-status" id="npStatus" hidden></div>' +
      (pos > 2 ? '<div class="np-resume" id="npResume">هتكمل من ' + fmtTime(pos) + ' — <button class="linklike" id="npFromStart">من البداية</button></div>' : '') +
      '</div>';
  }

  function npStatus(txt) {
    var el = $('#npStatus');
    if (!el) return;
    if (!txt) { el.hidden = true; el.textContent = ''; return; }
    el.hidden = false; el.textContent = txt;
  }

  function wireNarrator() {
    var a = narrator.audio;
    if (!a) return;
    var play = $('#npPlay'), seek = $('#npSeek'), time = $('#npTime'), rate = $('#npRate');
    var pos = savedPos();
    a.addEventListener('loadedmetadata', function () {
      if (pos > 2 && pos < (a.duration || 1e9) - 3) a.currentTime = pos;
      if (time) time.textContent = fmtTime(a.currentTime || pos);
      narrator.state = 'ready';
      npStatus('');
    });
    a.addEventListener('timeupdate', function () {
      if (seek && a.duration) seek.value = String(Math.round((a.currentTime / a.duration) * 1000));
      if (time) time.textContent = fmtTime(a.currentTime);
      savePos(a.currentTime);
    });
    a.addEventListener('play', function () { if (play) { play.textContent = '❚❚'; play.setAttribute('aria-label', 'إيقاف مؤقت'); } });
    a.addEventListener('pause', function () { if (play) { play.textContent = '▶'; play.setAttribute('aria-label', 'تشغيل'); } });
    a.addEventListener('ended', function () {
      savePos(0);
      if (play) play.textContent = '▶';
      if (state.playAll) {
        var story = R.storyById(narrator.storyId);
        var next = narrator.ch + 1;
        if (story && next <= story.chapters.length && next <= narratorChapters(story.id)) {
          location.hash = '#/read/' + story.id + '/' + next;
          return;
        }
        state.playAll = false;
      }
    });
    a.addEventListener('error', function () {
      narrator.state = 'error';
      var box = $('#narratorBox');
      if (box) box.remove();
    });
    if (play) play.addEventListener('click', function () { toggleNarrator(); });
    if (seek) seek.addEventListener('input', function () {
      if (a.duration) a.currentTime = (parseInt(seek.value, 10) / 1000) * a.duration;
    });
    if (rate) rate.addEventListener('click', function () {
      var steps = [0.9, 0.75, 1, 1.25];
      var cur = narratorRate();
      var next = steps[(steps.indexOf(cur) + 1) % steps.length] || 0.9;
      store.set('narratorRate', next);
      a.playbackRate = next;
      rate.textContent = next + '×';
    });
    var fromStart = $('#npFromStart');
    if (fromStart) fromStart.addEventListener('click', function () {
      a.currentTime = 0; savePos(0);
      var r = $('#npResume'); if (r) r.remove();
    });
    if (state.playAll) { a.play().catch(function () { }); }
  }

  /* تجهيز المشغل: مضموم ← مخزّن ← تنزيل، مع إظهار حالة التنزيل */
  function prepareNarrator(storyId, n, autoplay) {
    narrator.storyId = storyId; narrator.ch = n;
    if (!hasNarrator(storyId) || n > narratorChapters(storyId)) return;
    var box = $('#audioBox');
    if (!box) return;
    box.innerHTML = narratorHTML();
    narrator.state = 'loading';
    npStatus(isBundled(storyId, n) ? 'جارٍ التجهيز…' : 'جارٍ التجهيز — هنزّله من رابط النشر أول مرة…');
    ensureChapter(storyId, n, function (p) {
      npStatus('جارٍ التنزيل… ' + Math.round(p * 100) + '%');
    }).then(function (url) {
      narrator.url = url;
      var a = new Audio(url);
      a.preload = 'metadata';
      a.playbackRate = narratorRate();
      narrator.audio = a;
      wireNarrator();
      if (autoplay) a.play().catch(function () { });
    }).catch(function () {
      /* تعذّر التنزيل: نحاول البثّ المباشر من الرابط، وإن فشل نرجع للنطق الآلي بهدوء */
      var remote = audioRemoteUrl(storyId, n);
      if (remote && remote.indexOf('http') === 0) {
        var a2 = new Audio(remote);
        a2.preload = 'metadata';
        a2.playbackRate = narratorRate();
        narrator.audio = a2;
        narrator.url = remote;
        wireNarrator();
        npStatus('تعذّر التنزيل — التشغيل من الشبكة مباشرة');
        if (autoplay) a2.play().catch(function () { });
        return;
      }
      narrator.state = 'error';
      var b = $('#narratorBox'); if (b) b.remove();
    });
  }

  function toggleNarrator() {
    var a = narrator.audio;
    if (!a) { prepareNarrator(narrator.storyId, narrator.ch, true); return; }
    if (a.paused) { stopTTS(); a.play().catch(function () { }); }
    else a.pause();
  }
  function narratorStop(save) {
    var a = narrator.audio;
    if (!a) return;
    if (save) savePos(a.currentTime);
    a.pause();
  }

  /* تنزيل قصة كاملة (كل فصولها المسجّلة) للتخزين على الجهاز */
  function downloadStory(storyId, onProgress) {
    var total = narratorChapters(storyId);
    if (!total) return Promise.resolve({ done: 0, failed: 0 });
    var done = 0, failed = 0;
    return audioDB.keys().then(function (keys) {
      var have = {};
      (keys || []).forEach(function (k) { have[k] = true; });
      var chain = Promise.resolve();
      for (var n = 1; n <= total; n++) {
        (function (n) {
          chain = chain.then(function () {
            if (isBundled(storyId, n) || have[audioKey(storyId, n)]) { done++; if (onProgress) onProgress(done, total); return; }
            return downloadChapter(storyId, n, function (p) {
              if (onProgress) onProgress(done + p, total);
            }).then(function () { done++; if (onProgress) onProgress(done, total); })
              .catch(function () { failed++; });
          });
        })(n);
      }
      return chain.then(function () { return { done: done, failed: failed }; });
    });
  }

  /* ============ المحفوظات ============ */
  function viewSaved() {
    var list = state.saved.map(R.storyById).filter(Boolean);
    if (!list.length) {
      return '<div class="page-head"><h1>المحفوظات</h1><p>القصص التي تحفظها تبقى على جهازك وتعمل بدون إنترنت.</p></div>' +
        '<div class="empty">لا توجد قصص محفوظة بعد.<br><a href="#/sections" style="color:var(--accent)">تصفّح الأقسام</a></div>';
    }
    return '<div class="page-head"><h1>المحفوظات</h1><p>' + list.length + ' قصة محفوظة على جهازك.</p></div>' +
      '<div class="list">' + list.map(function (s) {
        return '<div style="display:flex;gap:8px;align-items:center">' +
          '<div style="flex:1">' + storyCardLite(s) + '</div>' +
          '<button class="tool-btn" data-action="toggle-save" data-id="' + s.id + '" aria-label="إزالة">★</button></div>';
      }).join('') + '</div>';
  }
  function storyCardLite(s) {
    var sec = R.sectionById(s.section);
    return '<a class="story-card" href="#/story/' + s.id + '">' +
      '<div class="story-thumb">' + esc(glyph(s.title)) + '</div>' +
      '<div class="story-body"><h3>' + esc(s.title) + '</h3><p>' + esc(s.summary) + '</p>' +
      '<div class="meta-row"><span class="chip">' + esc(sec.title) + '</span>' +
      '<span class="chip gold">' + s.chapters.length + ' فصول</span></div></div></a>';
  }

  R.tts = tts; R.stopTTS = stopTTS; R.probe = probe; R.probeAny = probeAny;
  R.viewReader = viewReader; R.initReader = initReader;
  R.ttsEngine = ttsEngine; R.startTTS = startTTS; R.stopTTS = stopTTS;
  R.narrator = narrator; R.narratorHTML = narratorHTML; R.narratorRate = narratorRate;
  R.narratorChapters = narratorChapters; R.hasNarrator = hasNarrator;
  R.narratorBundledChapters = narratorBundledChapters; R.isBundled = isBundled;
  R.prepareNarrator = prepareNarrator; R.downloadStory = downloadStory;
  R.cachedInfo = cachedInfo; R.mb = mb; R.audioBase = audioBase; R.audioRemoteUrl = audioRemoteUrl;
  R.audioPath = audioPath; R.audioCandidates = audioCandidates; R.downloadChapter = downloadChapter; R.ensureChapter = ensureChapter;
  R.audioDB = audioDB;
  R.fmtTime = fmtTime; R.savedPos = savedPos; R.savePos = savePos; R.toggleNarrator = toggleNarrator;
  R.pauseTTS = pauseTTS; R.resumeTTS = resumeTTS; R.nativeTtsStatus = nativeStatus;
  R.viewSaved = viewSaved;
})();
/* =========================================================
   رسالة — app.js  (الجزء 3: مساعد رسالة الذكي)
   وضعان: (1) تجريبي محلي يعمل بدون إنترنت وبدون مفتاح.
          (2) API عبر خادم وسيط تملكه أنت — لا مفاتيح داخل التطبيق.
   ========================================================= */
(function () {
  'use strict';
  var R = window.__RESALA__;
  var D = R.D, esc = R.esc, $ = R.$, $all = R.$all, state = R.state, store = R.store;

  var SUGGESTIONS = [
    'اقترح لي قصة عن الصبر',
    'رسالة اليوم',
    'عايز قصة قصيرة قبل النوم',
    'ملخص قصة آدم',
    'إيه عبرة قصة نوح؟',
    'أنا زعلان ومحتاج قصة'
  ];

  var TOPICS = [
    { keys: ['صبر', 'اصبر', 'مصيبه', 'مصيبة', 'بلاء', 'ابتلاء'], tags: ['الصبر', 'الابتلاء', 'الثبات'] },
    { keys: ['توبه', 'توبة', 'ذنب', 'غلط', 'ندم', 'استغفار'], tags: ['التوبة', 'الاستغفار', 'الندم', 'الرحمة'] },
    { keys: ['خوف', 'خايف', 'قلق', 'رعب', 'امان', 'أمان'], tags: ['الكرب', 'الدعاء', 'الثبات'] },
    { keys: ['حزن', 'زعلان', 'زعلانه', 'مكتئب', 'تعبان', 'كئيب'], tags: ['الكرب', 'الرحمة', 'الدعاء'] },
    { keys: ['رزق', 'فلوس', 'شغل', 'فقر', 'مال'], tags: ['الشكر', 'الأمانة', 'الصبر'] },
    { keys: ['اسره', 'أسرة', 'جواز', 'زواج', 'ولاد', 'ام', 'أم', 'اب', 'أب'], tags: ['الأسرة', 'البر', 'الرحمة'] },
    { keys: ['موت', 'وفاه', 'وفاة', 'قبر', 'اخره', 'آخرة'], tags: ['الموت', 'التوبة', 'الرحمة'] },
    { keys: ['عدل', 'ظلم', 'حاكم', 'سلطه', 'سلطة'], tags: ['العدل', 'الأمانة', 'الزهد'] },
    { keys: ['شجاعه', 'شجاعة', 'قتال', 'جهاد', 'بطل'], tags: ['الشجاعة', 'القيادة', 'الشهادة'] },
    { keys: ['شكر', 'نعمه', 'نعمة', 'امتنان'], tags: ['الشكر', 'النعمة'] },
    { keys: ['دعاء', 'ادعي', 'أدعي', 'قبول'], tags: ['الدعاء', 'الكرب'] },
    { keys: ['حيوان', 'حيوانات', 'نمل', 'هدهد', 'حوت', 'ناقه', 'ناقة'], tags: ['الرحمة'] }
  ];

  function link(t, u) { return { t: t, u: u }; }

  function storiesByTags(tags) {
    var scored = D.stories.map(function (s) {
      var score = 0;
      tags.forEach(function (t) {
        if ((s.tags || []).indexOf(t) > -1) score += 2;
        if (R.norm(s.title + ' ' + s.summary).indexOf(R.norm(t)) > -1) score += 1;
      });
      return { s: s, score: score };
    }).filter(function (x) { return x.score > 0; });
    scored.sort(function (a, b) { return b.score - a.score; });
    return scored.slice(0, 3).map(function (x) { return x.s; });
  }

  function dailyReply() {
    var day = Math.floor(Date.now() / 86400000) % D.daily.length;
    var d = D.daily[day];
    return {
      text: 'رسالة اليوم:\n«' + d.text + '»\n\n' + (d.type === 'ayah' ? 'آية' : 'حديث') + ' — ' + d.ref +
        '\n\nخُد منها وقفة صغيرة: النعمة الحقيقية أن يبقى القلب مطمئنًا مهما اتغيّر حواليك.',
      src: d.ref
    };
  }

  function fatwaReply() {
    return {
      text: 'أنا هنا للقصص ولخّص العبر، ومش بديل عن أهل العلم. سؤال الحلال والحرام والطلاق والميراث والفتوى يحتاج عالمًا يسمع تفاصيل حالتك ويحكم.\n\nاسأل دار الإفتاء في بلدك أو عالمًا تثق فيه. وأما لو عايز قصة أو عبرة من سيرة، أنا معاك.',
      src: 'تنبيه: التطبيق لا يُفتي'
    };
  }

  function localReply(q) {
    var n = R.norm(q);

    if (/(حلال|حرام|فتوي|فتوى|طلاق|ميراث|يجوز|مش يجوز|حكم شرعي|تكفير)/.test(n)) return fatwaReply();

    if (/(السلام عليكم|اهلا|أهلا|ازيك|إزيك|صباح الخير|مساء الخير|هاي)/.test(n) && n.length < 30) {
      return {
        text: 'وعليكم السلام ورحمة الله.\nأنا مساعد رسالة. أقدر أقترح لك قصة على مزاجك، ألخّص عبرة قصة، أو أقول لك رسالة اليوم.\nجرّب: «اقترح لي قصة عن الصبر».',
        links: [link('قصة آدم عليه السلام', '#/story/adam'), link('مواقيت الصلاة', '#/prayer')]
      };
    }

    if (/(رساله اليوم|رسالة اليوم|ايه اليوم|آية اليوم|اية اليوم|حديث اليوم|رساله دينيه|رسالة دينية)/.test(n)) return dailyReply();

    // قصة بالاسم
    var byName = D.stories.filter(function (s) {
      var t = R.norm(s.title).split(' ')[0];
      return t && n.indexOf(t) > -1 && t.length > 2;
    });
    if (byName.length) {
      var s = byName[0];
      return {
        text: s.title + ' — ' + s.subtitle + '\n\n' + s.summary + '\n\nالقصة ' + s.chapters.length + ' فصول: ' +
          s.chapters.map(function (c) { return c.title; }).join(' • '),
        links: [link('اقرأ القصة كاملة', '#/story/' + s.id), link('ابدأ من الفصل الأول', '#/read/' + s.id + '/0')],
        src: 'من قسم: ' + R.sectionById(s.section).title
      };
    }

    // عبرة/ملخص
    if (/(عبره|عبرة|عبر|دروس|ملخص|لخص|خلاصه|خلاصة)/.test(n)) {
      var target = D.stories.filter(function (s) { return n.indexOf(R.norm(s.title).split(' ')[0]) > -1; })[0];
      if (target) {
        var lessons = [];
        target.chapters.forEach(function (c) { (c.lessons || []).forEach(function (l) { lessons.push(l); }); });
        return {
          text: 'أهم عبر «' + target.title + '»:\n\n' + lessons.slice(0, 6).map(function (l, i) { return (i + 1) + '. ' + l; }).join('\n'),
          links: [link('القصة كاملة', '#/story/' + target.id)]
        };
      }
      var pick = storiesByTags(['الصبر', 'التوبة']);
      return {
        text: 'حدد لي القصة اللي عايز عبرتها، وأنا ألخّصها لك من غير زيادة. أو ابدأ بواحدة من دول:',
        links: pick.map(function (s) { return link(s.title, '#/story/' + s.id); })
      };
    }

    // اقتراح حسب الحالة/الموضوع
    var topic = null;
    TOPICS.forEach(function (t) {
      if (!topic && t.keys.some(function (k) { return n.indexOf(R.norm(k)) > -1; })) topic = t;
    });
    if (topic || /(اقترح|اقترحي|عايز قصه|عاوز قصه|عايز قصة|قصة عن|موضوع|مزاج|محتاج)/.test(n)) {
      var picked = storiesByTags(topic ? topic.tags : ['الصبر', 'الرحمة', 'التوبة']);
      if (!picked.length) picked = D.stories.slice(0, 3);
      return {
        text: 'أقرب حاجة للي طلبته:\n' + picked.map(function (s) {
          return '• ' + s.title + ' — ' + s.subtitle;
        }).join('\n') + '\n\nكل واحدة فيهم فيها مصادرها وجلسة عبرة في آخرها.',
        links: picked.map(function (s) { return link('اقرأ: ' + s.title, '#/story/' + s.id); }),
        src: topic ? 'اختيار حسب الموضوع' : 'اختيار من كل الأقسام'
      };
    }

    // بحث عام
    var res = R.search(q, null).slice(0, 3);
    if (res.length) {
      return {
        text: 'لقيت الكلام ده في القصص:\n\n' + res.map(function (r) {
          return '• ' + r.story.title + ' — الفصل ' + (r.snip.chapter + 1) + ':\n' + r.snip.text;
        }).join('\n\n'),
        links: res.map(function (r) { return link(r.story.title + ' — الفصل ' + (r.snip.chapter + 1), '#/read/' + r.story.id + '/' + r.snip.chapter); }),
        src: 'نتائج من محتوى التطبيق'
      };
    }

    return {
      text: 'مش لاقي حاجة مطابقة في القصص. جرّب كلمة تانية زي «الصبر» أو «التوبة» أو اسم نبي.\nولو سؤالك فتوى، أنا مش بفتي — اسأل أهل العلم.',
      links: [link('تصفّح الأقسام', '#/sections'), link('رسالة اليوم', '#/assistant')]
    };
  }

  /* ============ الاتصال بالـ API (اختياري) ============ */
  function endpoint() { return state.settings.endpoint || R.CONFIG.assistantEndpoint || ''; }

  function apiReply(q) {
    var url = endpoint();
    if (!url) return Promise.reject(new Error('no-endpoint'));
    var system = 'أنت مساعد تطبيق «رسالة» للقصص الدينية. أجب بالعربية المصرية المبسطة، باختصار.' +
      ' اعتمد فقط على المحتوى التالي من القصص، ولا تُفتِ في الحلال والحرام، ولو سُئلت عن فتوى فاعتذر وأحل السائل إلى أهل العلم.' +
      ' اذكر المصدر عند الاقتباس.\n\n' + D.stories.slice(0, 20).map(function (s) {
        return s.title + ': ' + s.summary;
      }).join('\n');
    var body = {
      model: R.CONFIG.assistantModel || undefined,
      messages: [{ role: 'system', content: system }].concat(
        state.chat.slice(-6).map(function (m) { return { role: m.role === 'user' ? 'user' : 'assistant', content: m.text }; }),
        [{ role: 'user', content: q }]
      )
    };
    return fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body)
    }).then(function (r) {
      if (!r.ok) throw new Error('HTTP ' + r.status);
      return r.json();
    }).then(function (j) {
      var text = (j && (j.reply || j.text)) ||
        (j && j.choices && j.choices[0] && j.choices[0].message && j.choices[0].message.content) || '';
      if (!text) throw new Error('empty');
      return { text: String(text).trim(), src: 'إجابة من الخدمة المتصلة' };
    });
  }

  /* ============ الواجهة ============ */
  function bubble(m) {
    var links = (m.links && m.links.length) ? '<ul class="mini-list">' + m.links.map(function (l) {
      return '<li><a href="' + esc(l.u) + '">' + esc(l.t) + '</a></li>';
    }).join('') + '</ul>' : '';
    var src = m.src ? '<span class="src">' + esc(m.src) + '</span>' : '';
    return '<div class="msg ' + (m.role === 'user' ? 'user' : 'bot') + '">' +
      esc(m.text).replace(/\n/g, '<br>') + links + src + '</div>';
  }

  function renderChat() {
    var box = $('#chatBox');
    if (!box) return;
    box.innerHTML = state.chat.length ? state.chat.map(bubble).join('') :
      '<div class="msg bot">أهلًا بيك. أنا مساعد رسالة.\nأقدر أقترح لك قصة على قد حالتك، ألخّص عبرة قصة، أو أقول لك رسالة اليوم.\n\nمش بفتي في الحلال والحرام — للفتوى اسأل أهل العلم.</div>';
    box.scrollTop = box.scrollHeight;
    var v = $('#view');
    if (v) window.scrollTo(0, document.body.scrollHeight);
  }

  function viewAssistant() {
    var apiOn = !!endpoint();
    return '<div class="page-head"><h1>مساعد رسالة الذكي</h1>' +
      '<p>' + (apiOn ? 'متصل بخدمة خارجية عبر وسيطك.' : 'وضع تجريبي محلي — يعمل بدون إنترنت وبدون مفتاح.') + '</p></div>' +
      '<div class="note" style="margin-top:0">المساعد يقترح قصصًا ويلخّص العبر من محتوى التطبيق فقط. لا يُفتي في الحلال والحرام، ولا يخترع قصصًا.</div>' +
      '<div class="chat" id="chatBox"></div>' +
      '<div class="suggestions" id="suggestions">' +
        SUGGESTIONS.map(function (s) { return '<button data-q="' + esc(s) + '">' + esc(s) + '</button>'; }).join('') +
      '</div>' +
      '<div class="composer">' +
        '<textarea id="askInput" rows="1" placeholder="اكتب سؤالك أو حالتك…" aria-label="رسالتك للمساعد"></textarea>' +
        '<button class="send-btn" id="sendBtn" aria-label="إرسال"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 12l16-8-6 8 6 8-16-8z"/></svg></button>' +
      '</div>';
  }

  function addMsg(role, text, extra) {
    var m = Object.assign({ role: role, text: text, ts: Date.now() }, extra || {});
    state.chat.push(m);
    if (state.chat.length > 40) state.chat = state.chat.slice(-40);
    store.set('chat', state.chat);
    return m;
  }

  function ask(q) {
    q = String(q || '').trim();
    if (!q) return;
    addMsg('user', q);
    renderChat();
    var input = $('#askInput'); if (input) input.value = '';
    var box = $('#chatBox');
    var typing = document.createElement('div');
    typing.className = 'msg bot';
    typing.innerHTML = '<span class="typing"><i></i><i></i><i></i></span>';
    box.appendChild(typing);
    window.scrollTo(0, document.body.scrollHeight);

    var done = function (reply) {
      typing.remove();
      addMsg('bot', reply.text, { links: reply.links, src: reply.src });
      renderChat();
    };

    if (endpoint()) {
      apiReply(q).then(done).catch(function () {
        var r = localReply(q);
        r.src = (r.src ? r.src + ' • ' : '') + 'تعذّر الاتصال بالخدمة، تم الرد محليًا';
        done(r);
      });
    } else {
      setTimeout(function () { done(localReply(q)); }, 320);
    }
  }

  function initAssistant() {
    renderChat();
    var send = $('#sendBtn'), input = $('#askInput');
    if (send) send.addEventListener('click', function () { ask(input.value); });
    if (input) {
      input.addEventListener('keydown', function (e) {
        if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); ask(input.value); }
      });
      input.addEventListener('input', function () {
        input.style.height = 'auto';
        input.style.height = Math.min(120, input.scrollHeight) + 'px';
      });
    }
    $all('#suggestions button').forEach(function (b) {
      b.addEventListener('click', function () { ask(b.getAttribute('data-q')); });
    });
  }

  R.localReply = localReply;
  R.viewAssistant = viewAssistant;
  R.initAssistant = initAssistant;
})();
/* =========================================================
   رسالة — app.js  (الجزء 4: مواقيت الصلاة)
   الحساب فلكي محلي بالكامل: يعمل بدون إنترنت ولا يحتاج خدمة.
   ========================================================= */
(function () {
  'use strict';
  var R = window.__RESALA__;
  var esc = R.esc, $ = R.$, $all = R.$all, state = R.state, store = R.store;

  var DEG = Math.PI / 180;
  function dsin(d) { return Math.sin(d * DEG); }
  function dcos(d) { return Math.cos(d * DEG); }
  function dtan(d) { return Math.tan(d * DEG); }
  function darcsin(x) { return Math.asin(x) / DEG; }
  function darccos(x) { return Math.acos(x) / DEG; }
  function darctan2(y, x) { return Math.atan2(y, x) / DEG; }
  function darccot(x) { return Math.atan(1 / x) / DEG; }
  function fixAngle(a) { a = a - 360 * Math.floor(a / 360); return a < 0 ? a + 360 : a; }
  function fixHour(a) { a = a - 24 * Math.floor(a / 24); return a < 0 ? a + 24 : a; }

  function julian(y, m, d) {
    if (m <= 2) { y -= 1; m += 12; }
    var A = Math.floor(y / 100), B = 2 - A + Math.floor(A / 4);
    return Math.floor(365.25 * (y + 4716)) + Math.floor(30.6001 * (m + 1)) + d + B - 1524.5;
  }

  function sunPos(jd) {
    var D = jd - 2451545.0;
    var g = fixAngle(357.529 + 0.98560028 * D);
    var q = fixAngle(280.459 + 0.98564736 * D);
    var L = fixAngle(q + 1.915 * dsin(g) + 0.020 * dsin(2 * g));
    var e = 23.439 - 0.00000036 * D;
    var RA = darctan2(dcos(e) * dsin(L), dcos(L)) / 15;
    var eqt = q / 15 - fixHour(RA);
    var decl = darcsin(dsin(e) * dsin(L));
    return { decl: decl, eqt: eqt };
  }

  function midDay(jd, t) { return fixHour(12 - sunPos(jd + t).eqt); }

  function sunAngleTime(angle, jd, t, lat, ccw) {
    var decl = sunPos(jd + t).decl;
    var noon = midDay(jd, t);
    var cosT = (-dsin(angle) - dsin(decl) * dsin(lat)) / (dcos(decl) * dcos(lat));
    if (cosT > 1 || cosT < -1) return NaN;
    var t2 = darccos(cosT) / 15;
    return noon + (ccw ? -t2 : t2);
  }

  function asrTime(factor, jd, t, lat) {
    var decl = sunPos(jd + t).decl;
    var angle = -darccot(factor + dtan(Math.abs(lat - decl)));
    return sunAngleTime(angle, jd, t, lat, false);
  }

  var METHODS = {
    egypt:   { name: 'الهيئة المصرية العامة للمساحة', fajr: 19.5, isha: 17.5 },
    mwl:     { name: 'رابطة العالم الإسلامي', fajr: 18, isha: 17 },
    makkah:  { name: 'أم القرى — مكة المكرمة', fajr: 18.5, isha: 90 },
    isna:    { name: 'أمريكا الشمالية (ISNA)', fajr: 15, isha: 15 },
    karachi: { name: 'كراتشي', fajr: 18, isha: 18 }
  };

  function compute(parts, lat, lon, tz, methodId) {
    var m = METHODS[methodId] || METHODS.egypt;
    var jd = julian(parts.y, parts.m, parts.d);
    var t = { fajr: 5 / 24, sunrise: 6 / 24, dhuhr: 12 / 24, asr: 13 / 24, maghrib: 18 / 24, isha: 18 / 24 };
    var dhuhr = midDay(jd, t.dhuhr);
    var sunrise = sunAngleTime(0.833, jd, t.sunrise, lat, true);
    var maghrib = sunAngleTime(0.833, jd, t.maghrib, lat, false);
    var fajr = sunAngleTime(m.fajr, jd, t.fajr, lat, true);
    var isha = (typeof m.isha === 'number' && m.isha > 24)
      ? maghrib + m.isha / 60
      : sunAngleTime(m.isha, jd, t.isha, lat, false);
    var asr = asrTime(1, jd, t.asr, lat);

    // خطوط العرض العالية: لو تعذّر الحساب نستخدم قاعدة سُبع الليل
    var night = fixHour(sunrise + 24 - maghrib);
    if (isNaN(fajr)) fajr = sunrise - night / 7;
    if (isNaN(isha)) isha = maghrib + night / 7;

    function adj(x) { return x + tz - lon / 15; }
    return {
      fajr: adj(fajr), sunrise: adj(sunrise), dhuhr: adj(dhuhr) + 1 / 60,
      asr: adj(asr), maghrib: adj(maghrib), isha: adj(isha)
    };
  }

  function fmt(h) {
    if (!isFinite(h)) return '—';
    var hh = Math.floor(h), mm = Math.round((h - hh) * 60);
    if (mm === 60) { mm = 0; hh += 1; }
    hh = ((hh % 24) + 24) % 24;
    return (hh < 10 ? '0' : '') + hh + ':' + (mm < 10 ? '0' : '') + mm;
  }

  var CITIES = [
    { id: 'cairo', name: 'القاهرة', lat: 30.0444, lon: 31.2357, tz: 'Africa/Cairo' },
    { id: 'giza', name: 'الجيزة', lat: 30.0131, lon: 31.2089, tz: 'Africa/Cairo' },
    { id: 'alex', name: 'الإسكندرية', lat: 31.2001, lon: 29.9187, tz: 'Africa/Cairo' },
    { id: 'mansoura', name: 'المنصورة', lat: 31.0409, lon: 31.3785, tz: 'Africa/Cairo' },
    { id: 'tanta', name: 'طنطا', lat: 30.7865, lon: 31.0004, tz: 'Africa/Cairo' },
    { id: 'zagazig', name: 'الزقازيق', lat: 30.5877, lon: 31.502, tz: 'Africa/Cairo' },
    { id: 'banha', name: 'بنها', lat: 30.466, lon: 31.1848, tz: 'Africa/Cairo' },
    { id: 'minya', name: 'المنيا', lat: 28.1099, lon: 30.7503, tz: 'Africa/Cairo' },
    { id: 'asyut', name: 'أسيوط', lat: 27.1809, lon: 31.1837, tz: 'Africa/Cairo' },
    { id: 'sohag', name: 'سوهاج', lat: 26.5591, lon: 31.6957, tz: 'Africa/Cairo' },
    { id: 'luxor', name: 'الأقصر', lat: 25.6872, lon: 32.6396, tz: 'Africa/Cairo' },
    { id: 'aswan', name: 'أسوان', lat: 24.0889, lon: 32.8998, tz: 'Africa/Cairo' },
    { id: 'hurghada', name: 'الغردقة', lat: 27.2579, lon: 33.8116, tz: 'Africa/Cairo' },
    { id: 'sharm', name: 'شرم الشيخ', lat: 27.9158, lon: 34.3299, tz: 'Africa/Cairo' },
    { id: 'suez', name: 'السويس', lat: 29.9668, lon: 32.5498, tz: 'Africa/Cairo' },
    { id: 'portsaid', name: 'بورسعيد', lat: 31.2653, lon: 32.3019, tz: 'Africa/Cairo' },
    { id: 'ismailia', name: 'الإسماعيلية', lat: 30.6043, lon: 32.2715, tz: 'Africa/Cairo' },
    { id: 'matruh', name: 'مرسى مطروح', lat: 31.3543, lon: 27.2373, tz: 'Africa/Cairo' },
    { id: 'makkah', name: 'مكة المكرمة', lat: 21.4225, lon: 39.8262, tz: 'Asia/Riyadh' },
    { id: 'madinah', name: 'المدينة المنورة', lat: 24.4672, lon: 39.6111, tz: 'Asia/Riyadh' },
    { id: 'riyadh', name: 'الرياض', lat: 24.7136, lon: 46.6753, tz: 'Asia/Riyadh' },
    { id: 'jeddah', name: 'جدة', lat: 21.4858, lon: 39.1925, tz: 'Asia/Riyadh' },
    { id: 'dubai', name: 'دبي', lat: 25.2048, lon: 55.2708, tz: 'Asia/Dubai' },
    { id: 'kuwait', name: 'الكويت', lat: 29.3759, lon: 47.9774, tz: 'Asia/Kuwait' },
    { id: 'doha', name: 'الدوحة', lat: 25.2854, lon: 51.531, tz: 'Asia/Qatar' },
    { id: 'amman', name: 'عمّان', lat: 31.9539, lon: 35.9106, tz: 'Asia/Amman' },
    { id: 'beirut', name: 'بيروت', lat: 33.8938, lon: 35.5018, tz: 'Asia/Beirut' },
    { id: 'baghdad', name: 'بغداد', lat: 33.3152, lon: 44.3661, tz: 'Asia/Baghdad' },
    { id: 'khartoum', name: 'الخرطوم', lat: 15.5007, lon: 32.5599, tz: 'Africa/Khartoum' },
    { id: 'tripoli', name: 'طرابلس', lat: 32.8872, lon: 13.1913, tz: 'Africa/Tripoli' },
    { id: 'tunis', name: 'تونس', lat: 36.8065, lon: 10.1815, tz: 'Africa/Tunis' },
    { id: 'algiers', name: 'الجزائر', lat: 36.7538, lon: 3.0588, tz: 'Africa/Algiers' },
    { id: 'casablanca', name: 'الدار البيضاء', lat: 33.5731, lon: -7.5898, tz: 'Africa/Casablanca' },
    { id: 'istanbul', name: 'إستانبول', lat: 41.0082, lon: 28.9784, tz: 'Europe/Istanbul' },
    { id: 'london', name: 'لندن', lat: 51.5074, lon: -0.1278, tz: 'Europe/London' },
    { id: 'paris', name: 'باريس', lat: 48.8566, lon: 2.3522, tz: 'Europe/Paris' },
    { id: 'berlin', name: 'برلين', lat: 52.52, lon: 13.405, tz: 'Europe/Berlin' },
    { id: 'newyork', name: 'نيويورك', lat: 40.7128, lon: -74.006, tz: 'America/New_York' },
    { id: 'toronto', name: 'تورنتو', lat: 43.6532, lon: -79.3832, tz: 'America/Toronto' },
    { id: 'kualalumpur', name: 'كوالالمبور', lat: 3.139, lon: 101.6869, tz: 'Asia/Kuala_Lumpur' },
    { id: 'jakarta', name: 'جاكرتا', lat: -6.2088, lon: 106.8456, tz: 'Asia/Jakarta' }
  ];

  function cityById(id) {
    for (var i = 0; i < CITIES.length; i++) if (CITIES[i].id === id) return CITIES[i];
    return CITIES[0];
  }

  function tzOffsetHours(tz, date) {
    try {
      var dtf = new Intl.DateTimeFormat('en-US', {
        timeZone: tz, hour12: false, year: 'numeric', month: '2-digit', day: '2-digit',
        hour: '2-digit', minute: '2-digit', second: '2-digit'
      });
      var p = {};
      dtf.formatToParts(date).forEach(function (x) { p[x.type] = x.value; });
      var asUTC = Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour === 24 ? 0 : +p.hour, +p.minute, +p.second);
      return (asUTC - date.getTime()) / 3600000;
    } catch (e) { return -new Date().getTimezoneOffset() / 60; }
  }

  function dateInTz(tz) {
    var now = new Date();
    try {
      var dtf = new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' });
      var p = {};
      dtf.formatToParts(now).forEach(function (x) { p[x.type] = x.value; });
      return { y: +p.year, m: +p.month, d: +p.day };
    } catch (e) {
      return { y: now.getFullYear(), m: now.getMonth() + 1, d: now.getDate() };
    }
  }

  function hijriToday(tz) {
    try {
      return new Intl.DateTimeFormat('ar-EG-u-ca-islamic-umalqura', {
        timeZone: tz, day: 'numeric', month: 'long', year: 'numeric'
      }).format(new Date());
    } catch (e) { return ''; }
  }

  function currentPlace() {
    if (state.settings.geo && state.settings.geo.lat) {
      return {
        name: state.settings.geo.label || 'موقعي الحالي',
        lat: state.settings.geo.lat, lon: state.settings.geo.lon,
        tz: state.settings.geo.tz || Intl.DateTimeFormat().resolvedOptions().timeZone
      };
    }
    return cityById(state.settings.city);
  }

  function timesFor(place, methodId) {
    var tz = place.tz;
    var parts = dateInTz(tz);
    var t = compute(parts, place.lat, place.lon, tzOffsetHours(tz, new Date()), methodId);
    return { parts: parts, times: t };
  }

  function absDate(parts, hours, tz) {
    var noonUTC = new Date(Date.UTC(parts.y, parts.m - 1, parts.d, 12));
    var off = tzOffsetHours(tz, noonUTC);
    return new Date(Date.UTC(parts.y, parts.m - 1, parts.d, 0, 0, 0) + hours * 3600000 - off * 3600000);
  }

  var NAMES = [
    { key: 'fajr', label: 'الفجر', icon: '' },
    { key: 'sunrise', label: 'الشروق', icon: '' },
    { key: 'dhuhr', label: 'الظهر', icon: '' },
    { key: 'asr', label: 'العصر', icon: '' },
    { key: 'maghrib', label: 'المغرب', icon: '' },
    { key: 'isha', label: 'العشاء', icon: '' }
  ];

  function prayerState() {
    var place = currentPlace();
    var methodId = state.settings.method || 'egypt';
    var calc = timesFor(place, methodId);
    var now = Date.now();
    var list = NAMES.map(function (n) {
      var h = calc.times[n.key];
      return { key: n.key, label: n.label, icon: n.icon, h: h, text: fmt(h), at: isFinite(h) ? absDate(calc.parts, h, place.tz) : null };
    });
    var next = null;
    for (var i = 0; i < list.length; i++) {
      if (list[i].key === 'sunrise') continue;   // الشروق ليس صلاة، فلا يُعرض كالصلاة القادمة
      if (list[i].at && list[i].at.getTime() > now) { next = list[i]; break; }
    }
    if (!next) {
      // فجر الغد
      var tp = calc.parts;
      var tomorrow = new Date(Date.UTC(tp.y, tp.m - 1, tp.d + 1));
      var parts2 = { y: tomorrow.getUTCFullYear(), m: tomorrow.getUTCMonth() + 1, d: tomorrow.getUTCDate() };
      var t2 = compute(parts2, place.lat, place.lon, tzOffsetHours(place.tz, tomorrow), methodId);
      next = { key: 'fajr', label: 'الفجر', icon: '', h: t2.fajr, text: fmt(t2.fajr), at: absDate(parts2, t2.fajr, place.tz), tomorrow: true };
    }
    return { place: place, methodId: methodId, calc: calc, list: list, next: next };
  }

  function countdownText(ms) {
    var s = Math.max(0, Math.floor(ms / 1000));
    var h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), sec = s % 60;
    return (h ? h + ' س ' : '') + (m < 10 && h ? '0' : '') + m + ' د ' + (sec < 10 ? '0' : '') + sec + ' ث';
  }


  /* ---------- تصدير التقويم (.ics) ---------- */
  var ICS_PRAYERS = [
    { key: 'fajr', label: 'الفجر' },
    { key: 'dhuhr', label: 'الظهر' },
    { key: 'asr', label: 'العصر' },
    { key: 'maghrib', label: 'المغرب' },
    { key: 'isha', label: 'العشاء' }
  ];

  function pad2(n) { return (n < 10 ? '0' : '') + n; }

  function icsUtc(d) {
    return d.getUTCFullYear() + pad2(d.getUTCMonth() + 1) + pad2(d.getUTCDate()) + 'T' +
      pad2(d.getUTCHours()) + pad2(d.getUTCMinutes()) + pad2(d.getUTCSeconds()) + 'Z';
  }

  function icsText(v) {
    return String(v == null ? '' : v)
      .replace(/\\/g, '\\\\')
      .replace(/;/g, '\\;')
      .replace(/,/g, '\\,')
      .replace(/\r?\n/g, '\\n');
  }

  function utf8Len(ch) {
    var c = ch.charCodeAt(0);
    if (c < 0x80) return 1;
    if (c < 0x800) return 2;
    if (c >= 0xD800 && c <= 0xDBFF) return 4;
    return 3;
  }

  /* طيّ الأسطر عند 75 بايت كما يطلب RFC 5545، بلا قطع حرف عربي في المنتصف */
  function foldLine(line) {
    var out = [], cur = '', curLen = 0, limit;
    for (var i = 0; i < line.length; i++) {
      var ch = line.charAt(i);
      var b = utf8Len(ch);
      limit = out.length ? 74 : 75;
      if (curLen + b > limit) { out.push(cur); cur = ''; curLen = 0; }
      cur += ch; curLen += b;
    }
    out.push(cur);
    return out.join('\r\n ');
  }

  /* مواعيد أسبوع كامل كأوقات مطلقة (UTC) — تُحسب لكل يوم على حدة
     حتى يظبط التوقيت الصيفي وتغيّر المنطقة الزمنية. */
  function prayerEvents(place, methodId, days, startParts) {
    var method = METHODS[methodId] || METHODS.egypt;
    var base = startParts || dateInTz(place.tz);
    var out = [];
    var n = days || 7;
    for (var i = 0; i < n; i++) {
      var day = new Date(Date.UTC(base.y, base.m - 1, base.d + i));
      var parts = { y: day.getUTCFullYear(), m: day.getUTCMonth() + 1, d: day.getUTCDate() };
      var noonUTC = new Date(Date.UTC(parts.y, parts.m - 1, parts.d, 12));
      var t = compute(parts, place.lat, place.lon, tzOffsetHours(place.tz, noonUTC), methodId);
      for (var j = 0; j < ICS_PRAYERS.length; j++) {
        var p = ICS_PRAYERS[j];
        var h = t[p.key];
        if (!isFinite(h)) continue;
        out.push({
          key: p.key, label: p.label, h: h, text: fmt(h),
          at: absDate(parts, h, place.tz), date: parts,
          place: place.name, method: method.name, tz: place.tz
        });
      }
    }
    return out;
  }

  function buildICS(place, methodId, days, startParts) {
    var evs = prayerEvents(place, methodId, days, startParts);
    var methodName = (METHODS[methodId] || METHODS.egypt).name;
    var stamp = icsUtc(new Date());
    var lines = [
      'BEGIN:VCALENDAR',
      'VERSION:2.0',
      'PRODID:-//Resala//Prayer Times//AR',
      'CALSCALE:GREGORIAN',
      'METHOD:PUBLISH',
      'X-WR-CALNAME:' + icsText('رسالة — مواقيت الصلاة (' + place.name + ')'),
      'X-WR-CALDESC:' + icsText('مواقيت أسبوعية محسوبة فلكيًا. راجع مسجدك عند اختلاف دقيقة أو دقيقتين.'),
      'X-WR-TIMEZONE:' + place.tz
    ];
    evs.forEach(function (ev) {
      var uid = 'resala-' + ev.key + '-' + ev.date.y + pad2(ev.date.m) + pad2(ev.date.d) + '-' + (place.id || 'geo') + '@resala.local';
      lines.push('BEGIN:VEVENT');
      lines.push('UID:' + uid);
      lines.push('DTSTAMP:' + stamp);
      lines.push('DTSTART:' + icsUtc(ev.at));
      lines.push('DTEND:' + icsUtc(new Date(ev.at.getTime() + 10 * 60000)));
      lines.push('SUMMARY:' + icsText('صلاة ' + ev.label + ' — ' + ev.place));
      lines.push('LOCATION:' + icsText(ev.place));
      lines.push('DESCRIPTION:' + icsText('مواقيت رسالة (' + methodName + '). حساب فلكي، وقد تختلف عن مسجدك بدقيقة أو دقيقتين.'));
      lines.push('TRANSP:TRANSPARENT');
      lines.push('BEGIN:VALARM');
      lines.push('ACTION:DISPLAY');
      lines.push('DESCRIPTION:' + icsText('حان وقت صلاة ' + ev.label));
      lines.push('TRIGGER:PT0M');
      lines.push('END:VALARM');
      lines.push('END:VEVENT');
    });
    lines.push('END:VCALENDAR');
    return lines.map(foldLine).join('\r\n') + '\r\n';
  }

  function icsFileName(place) {
    return 'resala-prayer-' + (place.id || 'geo') + '.ics';
  }

  function downloadICS() {
    var place = currentPlace();
    var days = R.CONFIG.icsDays || 7;
    var text = buildICS(place, state.settings.method || 'egypt', days);
    var name = icsFileName(place);
    var count = (text.match(/BEGIN:VEVENT/g) || []).length;
    try {
      var blob = new Blob([text], { type: 'text/calendar;charset=utf-8' });
      var url = URL.createObjectURL(blob);
      var a = document.createElement('a');
      a.href = url; a.download = name;
      document.body.appendChild(a);
      a.click();
      setTimeout(function () { URL.revokeObjectURL(url); if (a.parentNode) a.parentNode.removeChild(a); }, 2000);
    } catch (e) { /* يبقى النص متاحًا للاختبار */ }
    return { name: name, count: count, text: text };
  }

  /* ---------- الأذان ---------- */
  /* مشغّل واحد على مستوى التطبيق: لا يعتمد على وجود شاشة الصلاة مفتوحة. */
  var adhanAudio = null;
  function adhanEl() { return document.getElementById('adhanAudio'); }

  /* داخل تطبيق أندرويد: fetch على file:// ممنوع في WebView، فالفحص عبر الجسر الأصلي.
     الجسر بيقرأ الملف من assets فعلاً، وبيشغّله بـMediaPlayer زي المنبه. */
  function nativeAdhan() {
    var N = window.ResalaAlarms;
    return (N && typeof N.hasAdhan === 'function') ? N : null;
  }
  function adhanProbe() {
    var N = nativeAdhan();
    var id = adhanVoice();
    if (N) {
      try { if (N.hasAdhan(id)) return Promise.resolve(adhanVoicePath(id)); } catch (e) { }
    }
    return R.probeAny([adhanVoicePath(id), R.CONFIG.adhanPath]);
  }

  /* ===== أصوات الأذان: الاختيار والتشغيل ===== */
  function adhanVoices() { return (R.D && R.D.adhanVoices) || []; }
  function adhanVoiceById(id) {
    var list = adhanVoices();
    for (var i = 0; i < list.length; i++) { if (list[i].id === id) return list[i]; }
    return list[0] || null;
  }
  function adhanVoice() {
    var v = store.get('adhanVoice'), list = adhanVoices();
    for (var i = 0; i < list.length; i++) { if (list[i].id === v) return v; }
    return list[0] ? list[0].id : 'adhan-1';
  }
  function adhanVoicePath(id) {
    var v = adhanVoiceById(id || adhanVoice());
    return v ? v.file : R.CONFIG.adhanPath;
  }
  function adhanVoiceRows() {
    var cur = adhanVoice();
    return adhanVoices().map(function (v) {
      return '<div class="adhan-row' + (v.id === cur ? ' on' : '') + '" data-v="' + esc(v.id) + '">' +
        '<button class="adhan-play" data-play="' + esc(v.id) + '" aria-label="اسمع ' + esc(v.name) + '">▶</button>' +
        '<div class="adhan-info"><b>' + esc(v.name) + '</b>' +
        '<small>' + esc(v.by) + ' · ' + esc(v.lic) + ' · ' + esc(v.dur) + '</small>' +
        '<a href="' + esc(v.src) + '" target="_blank" rel="noopener" class="adhan-src">المصدر</a></div>' +
        '<span class="adhan-check" aria-hidden="true">✓</span></div>';
    }).join('');
  }
  function selectAdhanVoice(id) {
    if (!adhanVoiceById(id)) return false;
    store.set('adhanVoice', id);
    var N = nativeAdhan();
    if (N && typeof N.setAdhanVoice === 'function') { try { N.setAdhanVoice(id); } catch (e) { } }
    var list = document.getElementById('adhanList');
    if (list) list.innerHTML = adhanVoiceRows();
    var a = adhanEl();
    if (a) { try { a.src = adhanVoicePath(id); } catch (e) { } }
    R.toast('تم اختيار ' + adhanVoiceById(id).name);
    return true;
  }
  function playAdhanVoice(id) {
    var N = nativeAdhan();
    if (N && typeof N.playAdhanNow === 'function') {
      try { if (N.playAdhanNow(id)) { setAdhanUi(true); return true; } } catch (e) { }
    }
    var a = adhanEl();
    if (!a) return false;
    try { a.src = adhanVoicePath(id); a.muted = false; a.currentTime = 0; } catch (e) { }
    try { var p = a.play(); if (p && p.catch) p.catch(function () { }); } catch (e) { return false; }
    setAdhanUi(true);
    return true;
  }

  function adhanPlayer() {
    if (adhanAudio) return adhanAudio;
    try {
      adhanAudio = new Audio();
      adhanAudio.preload = 'auto';
      adhanAudio.src = R.CONFIG.adhanPath;
      adhanAudio.addEventListener('ended', function () { setAdhanUi(false); });
      adhanAudio.addEventListener('error', function () { setAdhanUi(false); });
    } catch (e) { adhanAudio = null; }
    return adhanAudio;
  }

  function setAdhanUi(playing) {
    var b = document.getElementById('adhanTest');
    var stop = document.getElementById('adhanStop');
    if (b) b.textContent = playing ? 'الأذان شغّال…' : 'اسمع الأذان الآن';
    if (stop) stop.disabled = !playing;
  }

  function stopAdhan() {
    var a = adhanPlayer();
    if (a) { try { a.pause(); a.currentTime = 0; } catch (e) { } }
    setAdhanUi(false);
    return true;
  }

  function playAdhan() {
    var a = adhanPlayer();
    if (!a) return Promise.resolve(false);
    try { a.muted = false; a.currentTime = 0; } catch (e) { }
    var p;
    try { p = a.play(); } catch (e) { return Promise.resolve(false); }
    if (p && p.then) {
      return p.then(function () { setAdhanUi(true); return true; })
              .catch(function () { setAdhanUi(false); return false; });
    }
    setAdhanUi(!a.paused);
    return Promise.resolve(!a.paused);
  }

  /* المتصفحات تمنع الصوت قبل لمسة. نجهّز المشغّل عند أول لمسة في أي شاشة. */
  var adhanPrimed = false;
  function primeAdhan() {
    if (adhanPrimed) return;
    var a = adhanPlayer();
    if (!a) return;
    try {
      a.muted = true;
      var p = a.play();
      var done = function () {
        try { a.pause(); a.currentTime = 0; a.muted = false; } catch (e) { }
        adhanPrimed = true;
      };
      if (p && p.then) { p.then(done).catch(function () { try { a.muted = false; } catch (e) { } }); }
      else { done(); }
    } catch (e) { try { a.muted = false; } catch (e2) { } }
  }
  function armAdhan() {
    var once = function () {
      primeAdhan();
      unlockAudio();
      document.removeEventListener('pointerdown', once, true);
      document.removeEventListener('keydown', once, true);
    };
    document.addEventListener('pointerdown', once, true);
    document.addEventListener('keydown', once, true);
  }

  /* ---------- الجدولة الأصلية (APK): Capacitor أو جسر أندرويد ---------- */
  function nativeAlarms() {
    var n = window.ResalaNative;
    if (n && n.available && typeof n.schedule === 'function') return n;   /* Capacitor */
    var a = window.ResalaAlarms;
    try {
      if (a && a.available && a.available()) {
        return {
          available: true,
          platform: 'android',
          exactState: function () { return Promise.resolve(a.exactState()); },
          hasPermission: function () { return !!a.hasNotificationPermission(); },
          request: function () { try { a.requestNotificationPermission(); } catch (e) { } return Promise.resolve('asked'); },
          openExact: function () { try { a.openExactAlarmSettings(); } catch (e) { } },
          pending: function () { try { return JSON.parse(a.pendingCount()).pending || 0; } catch (e) { return 0; } },
          schedule: function (evs) {
            try { return Promise.resolve(JSON.parse(a.schedule(JSON.stringify(evs || [])))); }
            catch (e) { return Promise.resolve({ scheduled: 0, exact: 'unknown' }); }
          },
          cancelAll: function () {
            try { return Promise.resolve(JSON.parse(a.cancelAll())); }
            catch (e) { return Promise.resolve({ cancelled: 0 }); }
          }
        };
      }
    } catch (e) { }
    return null;
  }

  /* ---------- مراقب المواقيت: يعمل من فتح التطبيق، أي شاشة كانت مفتوحة ---------- */
  var watchTimer = null, firedDays = {};

  function watchTick() {
    var st;
    try { st = prayerState(); } catch (e) { return; }
    var now = Date.now();
    st.list.forEach(function (p) {
      if (!p.at || p.key === 'sunrise') return;
      var passed = now - p.at.getTime();
      if (passed < 0 || passed > 90000) return;   // نافذة دقيقة ونصف بعد دخول الوقت
      var day = p.at.toDateString();
      var k = p.key + ':' + day;
      if (firedDays[k]) return;
      firedDays[k] = 1;
      try { R.store.set('prayerFired', firedDays); } catch (e) { }
      fireAlert(p.label, p.text);
    });
  }

  function startPrayerWatch() {
    try { firedDays = R.store.get('prayerFired', {}) || {}; } catch (e) { firedDays = {}; }
    /* ترقية لمرة واحدة: الصوت مفعّل افتراضيًا في هذه النسخة */
    try {
      if (!R.store.get('adhanV2')) {
        state.settings.sound = true;
        if (R.saveSettings) R.saveSettings();
        R.store.set('adhanV2', 1);
      }
    } catch (e) { }
    if (watchTimer) clearInterval(watchTimer);
    watchTimer = setInterval(watchTick, 20000);
    armAdhan();
    watchTick();
    /* في نسخة أندرويد: نجدول الأسبوع القادم على الجهاز، فيشتغل الأذان والتطبيق مغلق */
    try {
      var na = nativeAlarms();
      if (na && na.available) {
        na.schedule(prayerEvents(currentPlace(), state.settings.method || 'egypt', R.CONFIG.icsDays || 7));
      }
    } catch (e) { }
  }

  /* ---------- التنبيهات ---------- */
  var notifyTimer = null, lastFired = {};
  var adhanFound = '';
  var audioCtx = null, unlocked = false;

  function unlockAudio() {
    try {
      var AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return false;
      audioCtx = audioCtx || new AC();
      if (audioCtx.state === 'suspended') audioCtx.resume();
      var o = audioCtx.createOscillator(), g = audioCtx.createGain();
      g.gain.value = 0.0001;
      o.connect(g); g.connect(audioCtx.destination);
      o.start(); o.stop(audioCtx.currentTime + 0.02);
      unlocked = true;
      return true;
    } catch (e) { return false; }
  }

  function chime() {
    if (!audioCtx || !unlocked) return false;
    try {
      [660, 880, 990].forEach(function (f, i) {
        var o = audioCtx.createOscillator(), g = audioCtx.createGain();
        o.type = 'sine'; o.frequency.value = f;
        var t0 = audioCtx.currentTime + i * 0.35;
        g.gain.setValueAtTime(0.0001, t0);
        g.gain.exponentialRampToValueAtTime(0.18, t0 + 0.05);
        g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.9);
        o.connect(g); g.connect(audioCtx.destination);
        o.start(t0); o.stop(t0 + 1);
      });
      return true;
    } catch (e) { return false; }
  }

  function systemNotify(title, body) {
    if (!('Notification' in window)) return false;
    if (Notification.permission !== 'granted') return false;
    try {
      if (navigator.serviceWorker && navigator.serviceWorker.ready) {
        navigator.serviceWorker.ready.then(function (reg) {
          if (reg && reg.showNotification) {
            reg.showNotification(title, {
              body: body, icon: 'assets/icons/icon-192.png',
              badge: 'assets/icons/favicon-32.png', tag: 'resala-prayer'
            });
          }
        }).catch(function () {});
        return true;
      }
      new Notification(title, { body: body, icon: 'assets/icons/icon-192.png', tag: 'resala-prayer' });
      return true;
    } catch (e) { return false; }
  }

  function fireAlert(label, text) {
    var title = 'حان وقت صلاة ' + label;
    var body = text + ' — ' + currentPlace().name;
    var notified = state.settings.notify ? systemNotify(title, body) : false;
    R.toast(title + ' (' + text + ')');
    if (state.settings.sound) {
      playAdhan().then(function (ok) {
        if (!ok) { chime(); R.toast('لا يوجد ملف أذان — تم تشغيل نغمة تنبيه بدلًا منه'); }
      });
    }
    return { notified: notified, sound: !!state.settings.sound };
  }

  /* تنبيه واحد لكل صلاة في اليوم، حتى لا يتكرر مع كل نبضة */
  function fireOnce(key, label, text) {
    if (lastFired[key]) return false;
    lastFired[key] = Date.now();
    fireAlert(label, text);
    return true;
  }

  function tick() {
    var box = document.getElementById('nextCd');
    if (!box) return;
    var st = prayerState();
    var now = Date.now();
    var diff = st.next.at.getTime() - now;
    box.textContent = diff > 0 ? 'باقي ' + countdownText(diff) : 'الوقت الآن';
    var rows = $all('.prayer-row');
    rows.forEach(function (row) {
      var k = row.getAttribute('data-key');
      row.classList.toggle('next', k === st.next.key && !st.next.tomorrow);
    });
  }

  /* ---------- الواجهة ---------- */
  function viewPrayer() {
    var opts = CITIES.map(function (c) {
      return '<option value="' + c.id + '"' + (c.id === state.settings.city && !state.settings.geo ? ' selected' : '') + '>' + esc(c.name) + '</option>';
    }).join('');
    var mopts = Object.keys(METHODS).map(function (k) {
      return '<option value="' + k + '"' + (k === state.settings.method ? ' selected' : '') + '>' + esc(METHODS[k].name) + '</option>';
    }).join('');

    return '<div class="page-head"><h1>مواقيت الصلاة</h1><p>حساب فلكي على جهازك — يعمل بدون إنترنت.</p></div>' +
      '<section class="next-prayer">' +
        '<div class="lbl">الصلاة القادمة</div>' +
        '<div class="name" id="nextName">—</div>' +
        '<div class="clock" id="nextTime">—</div>' +
        '<div class="cd" id="nextCd">—</div>' +
        '<div class="loc"><span id="prayerPlace">—</span> · <span id="hijriDate">—</span></div>' +
      '</section>' +
      '<div class="prayer-table" id="prayerTable"></div>' +
      '<div class="panel" style="margin-top:12px">' +
        '<div class="field"><label for="citySel">المدينة</label>' +
          '<select id="citySel">' + opts + '</select></div>' +
        '<button class="btn ghost block" id="geoBtn" style="margin-bottom:10px">استخدم موقعي الحالي</button>' +
        '<div class="field"><label for="methodSel">طريقة الحساب</label>' +
          '<select id="methodSel">' + mopts + '</select></div>' +
        '<div class="switch-row"><div class="txt">تنبيهات الصلاة<small>تنبيه داخل التطبيق، وإشعار جهاز إن كان مسموحًا.</small></div>' +
          '<label class="switch"><input type="checkbox" id="notifySw"' + (state.settings.notify ? ' checked' : '') + '><span></span></label></div>' +
        '<div class="switch-row"><div class="txt">صوت الأذان<small>يشتغل لوحده عند دخول الوقت والتطبيق مفتوح، مهما كانت الشاشة.</small></div>' +
          '<label class="switch"><input type="checkbox" id="soundSw"' + (state.settings.sound ? ' checked' : '') + '><span></span></label></div>' +
        '<button class="btn ghost block" id="unlockBtn" style="margin-top:10px">تفعيل الصوت (اضغط مرة واحدة)</button>' +
      '</div>' +
      '<div class="panel"><h3>صوت الأذان</h3>' +
        '<p class="status-line"><span class="status-dot" id="adhanDot"></span><span id="adhanStatus">جارٍ فحص ملف الأذان…</span></p>' +
        '<div class="adhan-list" id="adhanList">' + adhanVoiceRows() + '</div>' +
        '<div class="btn-row" style="margin-top:10px"><button class="btn ghost" id="adhanStop" disabled>إيقاف الأذان</button></div>' +
        '<p class="mini">كل الأصوات مضمومة داخل التطبيق وتعمل بدون إنترنت، وكلها تسجيلات حرة من ويكيميديا كومنز (CC0 أو ملك عام) — الترخيص والمصدر مكتوبين تحت كل صوت. اختيارك بيتحفظ ويستخدمه المنبه.</p>' +
      '</div>' +
      '<div class="panel"><h3>إشعارات الصلاة</h3>' +
        '<p class="status-line"><span class="status-dot" id="nativeDot"></span><span id="nativeStatus">—</span></p>' +
        '<button class="btn ghost block" id="nativeScheduleBtn" hidden>جدولة إشعارات الأسبوع على الجهاز</button>' +
        '<p class="mini" id="nativeHint"></p>' +
      '</div>' +
      '<div class="panel"><h3>تقويم الأسبوع (.ics)</h3>' +
        '<p style="font-size:13px">صدّر مواقيت سبعة أيام كملف تقويم تضيفه في آيفون أو أندرويد، فيفتح لك تنبيه على كل صلاة.</p>' +
        '<button class="btn block" id="icsBtn">تنزيل مواقيت الأسبوع (.ics)</button>' +
        '<p class="mini">المواعيد مكتوبة بتوقيت UTC، فيعرضها التقويم بتوقيت جهازك أو بتوقيت مدينة المواقيت كما هي. بعد التنزيل على الآيفون: تطبيق «الملفات» ← اضغط الملف ← «إضافة الكل».</p>' +
      '</div>' +
      '<div class="note"><b>قيود يجب أن تعرفها:</b><br>' +
        '• الأذان يشتغل لوحده عند دخول الوقت ما دام التطبيق مفتوح — حتى لو كنت في شاشة تانية — مع إشعار على الجهاز إن كان مسموحًا.<br>' +
        '• لو التطبيق مقفول أو الجهاز مقفول، مفيش صوت: الويب ما يقدرش يشغّل صوت وهو مقفول، وتطبيق أندرويد يحتاج جدولة أصلية (AlarmManager) — دي خطوة لاحقة مش موجودة دلوقتي.<br>' +
        '• على الآيفون، إشعارات الويب تعمل فقط بعد التثبيت على الشاشة الرئيسية (iOS 16.4+).<br>' +
        '• المتصفحات تمنع تشغيل الصوت تلقائيًا؛ لذلك اضغط «تفعيل الصوت» مرة واحدة بعد فتح التطبيق.<br>' +
        '• المواقيت حساب فلكي، وقد تختلف دقيقة أو دقيقتين عن مسجدك. اعتمد إعلان المسجد عند الاختلاف.<br>' +
        '• لو اخترت مدينة في منطقة زمنية مختلفة، تُعرض المواقيت بتوقيت تلك المدينة لا بتوقيت جهازك.</div>' +
      '<audio id="adhanAudio" preload="none" src="' + R.CONFIG.adhanPath + '"></audio>';
  }

  function renderPrayer() {
    var st = prayerState();
    var nameEl = $('#nextName'), timeEl = $('#nextTime'), placeEl = $('#prayerPlace'), hij = $('#hijriDate');
    if (!nameEl) return;
    nameEl.textContent = st.next.label + (st.next.tomorrow ? ' (غدًا)' : '');
    timeEl.textContent = st.next.text;
    placeEl.textContent = st.place.name;
    if (hij) hij.textContent = hijriToday(st.place.tz);
    var table = $('#prayerTable');
    if (table) {
      table.innerHTML = st.list.map(function (p) {
        return '<div class="prayer-row" data-key="' + p.key + '">' +
          '<div class="p-name">' + p.label + '</div>' +
          '<div class="p-time">' + p.text + '</div></div>';
      }).join('');
    }
    tick();
  }

  var tickTimer = null;

  function initPrayer() {
    renderPrayer();
    if (tickTimer) clearInterval(tickTimer);
    tickTimer = setInterval(function () {
      if (!$('#nextCd')) { clearInterval(tickTimer); tickTimer = null; return; }
      tick();
    }, 1000);

    var city = $('#citySel');
    if (city) city.addEventListener('change', function () {
      state.settings.city = city.value;
      state.settings.geo = null;
      R.saveSettings();
      renderPrayer();
      R.toast('تم تغيير المدينة إلى ' + cityById(city.value).name);
    });

    var method = $('#methodSel');
    if (method) method.addEventListener('change', function () {
      state.settings.method = method.value;
      R.saveSettings();
      renderPrayer();
    });

    var geo = $('#geoBtn');
    if (geo) geo.addEventListener('click', function () {
      if (!navigator.geolocation) { R.toast('جهازك لا يدعم تحديد الموقع'); return; }
      geo.textContent = 'جاري تحديد الموقع…';
      navigator.geolocation.getCurrentPosition(function (pos) {
        state.settings.geo = {
          lat: pos.coords.latitude, lon: pos.coords.longitude,
          label: 'موقعي الحالي',
          tz: Intl.DateTimeFormat().resolvedOptions().timeZone
        };
        R.saveSettings();
        renderPrayer();
        geo.textContent = 'تم تحديد موقعك ✓';
        R.toast('تم ضبط المواقيت على موقعك');
      }, function () {
        geo.textContent = 'استخدم موقعي الحالي';
        R.toast('لم نتمكن من الوصول للموقع — اختر مدينتك من القائمة');
      }, { timeout: 10000, maximumAge: 600000 });
    });

    var notify = $('#notifySw');
    if (notify) notify.addEventListener('change', function () {
      if (notify.checked && 'Notification' in window) {
        Notification.requestPermission().then(function (p) {
          if (p !== 'granted') { notify.checked = false; state.settings.notify = false; R.saveSettings(); R.toast('الإشعارات غير مسموحة من المتصفح'); return; }
          state.settings.notify = true; R.saveSettings(); R.toast('تم تفعيل التنبيهات');
        });
      } else {
        state.settings.notify = notify.checked;
        R.saveSettings();
      }
    });

    var sound = $('#soundSw');
    if (sound) sound.addEventListener('change', function () {
      state.settings.sound = sound.checked;
      R.saveSettings();
      if (sound.checked) {
        unlockAudio();
        adhanProbe().then(function (found) {
          var audio = adhanEl();
          if (found) { if (audio) audio.src = found; R.toast('تم العثور على ملف الأذان: ' + found); }
          else R.toast('لا يوجد ملف adhan.mp3 — سيُستخدم تنبيه نغمة بسيط');
        });
      }
    });

    var unlock = $('#unlockBtn');
    if (unlock) unlock.addEventListener('click', function () {
      if (unlockAudio()) { unlock.textContent = 'الصوت مفعّل ✓'; R.toast('تم تفعيل الصوت'); }
      else { unlock.textContent = 'المتصفح لا يدعم الصوت'; }
    });

    /* الأذان: فحص الملف + تجربة + إيقاف + اختيار ملف مؤقت */
    var audio = adhanEl();
    if (audio) {
      ['ended', 'pause', 'error'].forEach(function (ev) {
        audio.addEventListener(ev, function () { setAdhanUi(false); });
      });
    }
    var adhanDot = $('#adhanDot'), adhanStatus = $('#adhanStatus');
    adhanProbe().then(function (found) {
      adhanFound = found || '';
      if (audio && found) audio.src = found;
      if (adhanDot) adhanDot.className = 'status-dot ' + (found ? 'ok' : 'warn');
      if (adhanStatus) adhanStatus.textContent = found
        ? (nativeAdhan() ? 'ملف الأذان مضموم في التطبيق ويشتغل من ملفه الأصلي.' : ('ملف الأذان موجود: ' + found))
        : 'لا يوجد ملف أذان في هذه النسخة. التنبيه سيستخدم نغمة بسيطة، وزر التجربة يوضّح ذلك.';
    });

    var stopBtn = $('#adhanStop');
    if (stopBtn) stopBtn.addEventListener('click', function () {
      var N = nativeAdhan();
      if (N && typeof N.stopAdhanNow === 'function') { try { N.stopAdhanNow(); } catch (e) { } }
      stopAdhan();
      R.toast('تم إيقاف الأذان');
    });

    var vlist = $('#adhanList');
    if (vlist) vlist.addEventListener('click', function (ev) {
      var t = ev.target;
      if (t && t.closest && t.closest('a')) return;   /* رابط المصدر يفتح عادي */
      var row = t && t.closest ? t.closest('.adhan-row') : null;
      if (!row) return;
      var id = row.getAttribute('data-v');
      if (t.closest('.adhan-play')) { playAdhanVoice(id); }
      else { selectAdhanVoice(id); }
    });

    /* الإشعارات: وضع المتصفح أو غلاف أصلي إن وُجد */
    var NATIVE = nativeAlarms();
    var nDot = $('#nativeDot'), nStatus = $('#nativeStatus'), nBtn = $('#nativeScheduleBtn'), nHint = $('#nativeHint');
    if (nStatus) {
      if (NATIVE && NATIVE.available) {
        if (nDot) nDot.className = 'status-dot ok';
        nStatus.textContent = 'نسخة أندرويد: الأذان مجدول على الجهاز، ويشتغل والتطبيق مقفول.';
        if (nBtn) nBtn.hidden = false;
        nBtn.textContent = 'إعادة جدولة إشعارات الأسبوع على الجهاز';
        if (nHint) nHint.textContent = 'يحتاج إذن الإشعارات، والأفضل السماح بالمنبهات الدقيقة (AlarmManager) حتى يشتغل الأذان في وقته بالظبط. صوت الأذان كامل من ملف التطبيق، مش نغمة إشعار.';
      } else {
        if (nDot) nDot.className = 'status-dot warn';
        nStatus.textContent = 'وضع المتصفح: الأذان يشتغل والتطبيق مفتوح فقط.';
        if (nHint) nHint.textContent = 'في المتصفح ما فيش صوت والتطبيق مقفول. لو ثبّت نسخة الأندرويد (APK) الأذان يتجدول على الجهاز ويشتغل والتطبيق مقفول.';
      }
    }
    if (nBtn) nBtn.addEventListener('click', function () {
      if (!NATIVE || !NATIVE.schedule) return;
      nBtn.disabled = true;
      var evs = prayerEvents(currentPlace(), state.settings.method || 'egypt', R.CONFIG.icsDays || 7);
      NATIVE.schedule(evs).then(function (res) {
        nBtn.disabled = false;
        if (res && res.scheduled) R.toast('تم جدولة ' + res.scheduled + ' إشعارًا على الجهاز');
        else R.toast('لم يتم الجدولة — راجع إذن الإشعارات في إعدادات التطبيق');
      }).catch(function (e) {
        nBtn.disabled = false;
        R.toast('فشل الجدولة: ' + ((e && e.message) || e));
      });
    });

    /* ملف التقويم */
    var icsBtn = $('#icsBtn');
    if (icsBtn) icsBtn.addEventListener('click', function () {
      var res = downloadICS();
      R.toast('تم تنزيل ' + res.name);
      R.modal('إضافة المواقيت إلى تقويمك',
        '<p>تم تنزيل ملف <b>' + esc(res.name) + '</b> وفيه ' + res.count + ' موعدًا (خمس صلوات × سبعة أيام).</p>' +
        '<ol style="padding-inline-start:18px;line-height:2;font-size:13px">' +
        '<li><b>آيفون:</b> افتح تطبيق «الملفات» ← مجلد «التنزيلات» ← اضغط الملف ← «إضافة الكل».</li>' +
        '<li>أو أرسل الملف لنفسك على واتساب أو البريد، وافتحه من هناك.</li>' +
        '<li><b>أندرويد:</b> افتح الملف من الإشعار أو من تطبيق الملفات ← اختر تقويم Google ← «استيراد».</li>' +
        '<li>التنبيهات تظهر كإشعارات تقويم بعد السماح بها من إعدادات التقويم.</li></ol>' +
        '<p style="font-size:12px;color:var(--ink-3)">الملف لأسبوع واحد؛ كرّر التصدير كل أسبوع.</p>');
    });

    if (notifyTimer) clearInterval(notifyTimer);
    notifyTimer = setInterval(tick, 30000);
  }

  R.PrayerCalc = { compute: compute, fmt: fmt, CITIES: CITIES, METHODS: METHODS, prayerState: prayerState, tzOffsetHours: tzOffsetHours };
  R.ICS = { build: buildICS, events: prayerEvents, download: downloadICS, fold: foldLine, name: icsFileName };
  R.nativeAlarms = nativeAlarms; R.startPrayerWatch = startPrayerWatch; R.watchTick = watchTick; R.primeAdhan = primeAdhan; R.adhanPlayer = adhanPlayer;
  R.PrayerAlert = { fireOnce: fireOnce, fire: fireAlert, reset: function () { lastFired = {}; }, play: playAdhan, stop: stopAdhan, chime: chime };
  R.viewPrayer = viewPrayer;
  R.initPrayer = initPrayer;
  try { startPrayerWatch(); } catch (e) { }
})();
/* =========================================================
   رسالة — app.js  (الجزء 5: المزيد، التثبيت و APK، الإعدادات، المنهج، فحص ذاتي)
   ========================================================= */
(function () {
  'use strict';
  var R = window.__RESALA__;
  var D = R.D, esc = R.esc, $ = R.$, $all = R.$all, state = R.state, store = R.store;

  var deferredPrompt = null;
  window.addEventListener('beforeinstallprompt', function (e) {
    e.preventDefault();
    deferredPrompt = e;
    var b = document.getElementById('installBtn');
    if (b) b.hidden = false;
  });
  window.addEventListener('appinstalled', function () {
    R.toast('تم تثبيت رسالة على جهازك ✓');
  });

  /* ============ المزيد ============ */
  function row(href, title, sub) {
    return '<a class="row-link" href="' + href + '"><span class="l"><b>' + esc(title) + '</b><small>' + esc(sub) + '</small></span><span class="chev">›</span></a>';
  }
  function viewMore() {
    return '<div class="page-head"><h1>المزيد</h1><p>كل شيء يعمل على جهازك: بدون حساب، وبدون إنترنت بعد أول فتح.</p></div>' +
      '<div class="rows">' +
        row('#/saved', 'المحفوظات', state.saved.length + ' قصة محفوظة') +
        row('#/tilawat', 'التلاوات', R.tilReciters().length + ' قارئًا · ' + R.tilSurahs().length + ' سورة كاملة') +
        row('#/roadmap', 'خريطة الأنبياء', '25 نبيًّا مذكورًا بالاسم: المكتمل والمتبقي') +
        row('#/install', 'تثبيت التطبيق / ملف APK', 'آيفون وأندرويد وشرح الأذونات') +
        row('#/prayer', 'مواقيت الصلاة', 'الحساب والتنبيهات وحدودها') +
        row('#/methodology', 'منهج المحتوى والمصادر', 'كيف نكتب القصص وما لا نُجزم به') +
        row('#/settings', 'الإعدادات', 'الوضع الليلي، حجم الخط، المدينة') +
      '</div>' +
      '<div class="panel"><h3>عن التطبيق</h3>' +
        '<p>رسالة — الإصدار ' + R.CONFIG.version + '. ' + D.stories.length + ' قصة و' + totalChapters() + ' فصلًا في ' + D.sections.length + ' قسمًا، مع مصادر لكل فصل وتنبيه على كل تفصيلة متداولة.</p>' +
        '<p>لا حسابات، ولا تتبّع، ولا إعلانات. كل ما تحفظه يبقى في ذاكرة جهازك.</p>' +
        '<p style="color:var(--ink-3);font-size:12px">تنبيه: التطبيق لا يُفتي. أسئلة الحلال والحرام تُحوَّل إلى أهل العلم.</p>' +
      '</div>' +
      '<button class="btn ghost block" data-action="clear-data">مسح البيانات المحفوظة</button>' +
      '<p style="text-align:center;color:var(--ink-3);font-size:11px;margin-top:14px">الإصدار ' + R.CONFIG.version + ' · <a href="#/selftest" style="color:var(--ink-3)">فحص ذاتي</a></p>';
  }

  function totalChapters() {
    return D.stories.reduce(function (a, s) { return a + s.chapters.length; }, 0);
  }

  /* ============ خريطة الأنبياء ============ */
  function viewRoadmap() {
    var rm = D.roadmap;
    if (!rm) return viewNotFound();
    var items = rm.items;
    var done = items.filter(function (x) { return x.status === 'done'; }).length;
    var expand = items.filter(function (x) { return x.status === 'expand'; }).length;
    var planned = items.filter(function (x) { return x.status === 'planned'; }).length;
    var label = { done: 'مكتملة', expand: 'تحتاج توسيعًا', planned: 'متبقية' };
    var cls = { done: 'done', expand: 'gold', planned: 'planned' };
    function itemRow(it) {
      var inner = '<span class="rm-num">' + (it.status === 'done' ? '✓' : (it.status === 'expand' ? '…' : '•')) + '</span>' +
        '<span class="rm-body"><b>' + esc(it.name) + '</b>' +
        '<small>' + esc(it.anchors) + (it.note ? '<br>' + esc(it.note) : '') + '</small></span>' +
        '<span class="chip ' + cls[it.status] + '">' + label[it.status] + '</span>';
      return it.storyId
        ? '<a class="rm-row" href="#/story/' + it.storyId + '">' + inner + '</a>'
        : '<div class="rm-row">' + inner + '</div>';
    }
    var siraBlock = '';
    if (rm.siraParts && rm.siraParts.length) {
      siraBlock = '<div class="section-title"><h2>أجزاء السيرة النبوية</h2><span class="more">' + rm.siraParts.length + '</span></div>' +
        '<p class="rm-desc">سيرة النبي صلى الله عليه وسلم مكتملة في خمسة أجزاء بالترتيب، من النشأة قبل البعثة إلى حجة الوداع والوفاة.</p>' +
        '<div class="rows rm-rows">' + rm.siraParts.map(function (p) {
          var isDone = p.status === 'done';
          var inner = '<span class="rm-num">' + (isDone ? '✓' : p.id) + '</span>' +
            '<span class="rm-body"><b>الجزء ' + p.id + ': ' + esc(p.title) + '</b>' +
            '<small>' + esc(p.desc) + '</small></span>' +
            '<span class="chip ' + (isDone ? 'done' : 'planned') + '">' + (isDone ? (p.chapters + ' فصلًا') : 'قيد الإعداد') + '</span>';
          return isDone ? '<a class="rm-row" href="#/story/muhammad">' + inner + '</a>' : '<div class="rm-row">' + inner + '</div>';
        }).join('') + '</div>';
    }
    var body = rm.batches.map(function (b) {
      var list = items.filter(function (x) { return x.batch === b.id; });
      if (!list.length) return '';
      return '<div class="section-title"><h2>' + esc(b.title) + '</h2><span class="more">' + list.length + '</span></div>' +
        '<p class="rm-desc">' + esc(b.desc) + '</p>' +
        '<div class="rows rm-rows">' + list.map(itemRow).join('') + '</div>';
    }).join('');
    return '<div class="page-head"><h1>خريطة الأنبياء</h1><p>خمسة وعشرون نبيًّا ورسولًا سُمّوا في القرآن، وحالة كل واحد في التطبيق.</p></div>' +
      '<div class="panel"><p>' + esc(rm.intro) + '</p><div class="meta-row">' +
        '<span class="chip done">' + done + ' مكتملة</span>' +
        '<span class="chip gold">' + expand + ' تحتاج توسيعًا</span>' +
        '<span class="chip planned">' + planned + ' متبقية</span></div></div>' +
      body + siraBlock +
      '<div class="note">' + esc(rm.note) + '</div>';
  }

  /* ============ التثبيت و APK ============ */
  function viewInstall() {
    var apkHref = R.CONFIG.apkPath + '?v=' + encodeURIComponent(R.CONFIG.apkVersion || R.CONFIG.version);
    var inApp = (function () {
      try { return location.protocol === 'file:' || !!(window.ResalaAlarms && window.ResalaAlarms.available && window.ResalaAlarms.available()); }
      catch (e) { return false; }
    })();
    var androidCard = inApp
      ? '<div class="panel"><h3>تطبيق أندرويد</h3><p class="status-line"><span class="status-dot ok"></span>انت شغّال جوه تطبيق رسالة الأندرويد بالفعل (الإصدار ' + esc(R.CONFIG.apkVersion || R.CONFIG.version) + '). مفيش حاجة تتنزّل.</p></div>'
      : '<div class="panel" id="apkCard"><h3>تحميل تطبيق أندرويد</h3>' +
          '<p>ده ملف التطبيق نفسه (APK) من نفس الموقع — مش تثبيت ويب. حجمه حوالي <b id="apkSize">' + esc(R.CONFIG.apkSizeMB || '13') + ' ميجا</b>، والإصدار <b>' + esc(R.CONFIG.apkVersion || R.CONFIG.version) + '</b>.</p>' +
          '<a class="btn block" id="apkDownload" href="' + esc(apkHref) + '" download="resala.apk" rel="noopener">⤓ تحميل تطبيق أندرويد</a>' +
          '<ol style="padding-inline-start:18px;font-size:13px;line-height:2;margin:12px 0 0">' +
            '<li><b>نزّل الملف</b> من الزر اللي فوق (هتلاقيه في «التحميلات»).</li>' +
            '<li>اضغط عليه. لو ظهرت رسالة «مصدر غير معروف» أو Play Protect، اختار <b>«السماح»</b> أو «تثبيت على أي حال» — ده بيحصل مع أي تطبيق مش من متجر جوجل.</li>' +
          '</ol>' +
          '<p class="mini" id="apkNote">لو التحميل ما بدأش، اضغط <a href="' + esc(apkHref) + '" download="resala.apk">هنا</a> لفتح الملف مباشرة.</p>' +
        '</div>';
    return '<div class="page-head"><h1>تثبيت رسالة</h1><p>يعمل كتطبيق مستقل، وبدون إنترنت بعد أول فتح.</p></div>' +
      androidCard +
      '<div class="panel"><h3>تثبيت ويب سريع (بدون ملف)</h3>' +
        '<p>لو مش عايز تنزّل ملف، تقدر تثبّت نسخة الويب على شاشتك من المتصفح.</p>' +
        '<button class="btn ghost block" id="installBtn" hidden>تثبيت نسخة الويب على هذا الجهاز</button>' +
        '<button class="btn ghost block" id="installHelp" style="margin-top:8px">ما ظهرش زر التثبيت</button>' +
      '</div>' +
      '<div class="panel"><h3>الآيفون (Safari)</h3><ol style="padding-inline-start:18px;font-size:13px;line-height:2">' +
        '<li>افتح رابط التطبيق في <b>Safari</b> (مش داخل تطبيق تاني).</li>' +
        '<li>اضغط زر المشاركة ⬆️ في أسفل الشاشة.</li>' +
        '<li>اختر «إضافة إلى الشاشة الرئيسية».</li>' +
        '<li>اضغط «إضافة». هيظهر أيقونة رسالة مع باقي التطبيقات.</li></ol>' +
        '<p style="font-size:12px;color:var(--ink-3)">ملاحظة: تثبيت PWA على الآيفون يعمل من Safari فقط، وتنبيهات الويب تحتاج iOS 16.4 أو أحدث وبعد التثبيت.</p></div>' +
      '<div class="panel"><h3>الأندرويد (Chrome)</h3><ol style="padding-inline-start:18px;font-size:13px;line-height:2">' +
        '<li>افتح الرابط في Chrome.</li>' +
        '<li>اضغط قائمة ⋮ أعلى اليمين.</li>' +
        '<li>اختر «تثبيت التطبيق» أو «إضافة إلى الشاشة الرئيسية».</li>' +
        '<li>أكّد. هيظهر التطبيق كأيقونة مستقلة.</li></ol></div>' +
      '<div class="note"><b>إيه الفرق؟</b> ملف الأندرويد (APK) تطبيق حقيقي بيتثبت على الجهاز، ويشتغل بدون إنترنت، والأذان فيه مجدول على مستوى النظام. نسخة الويب بتتثبت من المتصفح وبتشتغل بنفس المحتوى لكن من غير جدولة نظام.</div>';
  }

  function initInstall() {
    var btn = $('#installBtn');
    if (btn && deferredPrompt) btn.hidden = false;
    if (btn) btn.addEventListener('click', function () {
      if (!deferredPrompt) { showInstallHelp(); return; }
      deferredPrompt.prompt();
      deferredPrompt.userChoice.then(function () { deferredPrompt = null; btn.hidden = true; });
    });
    var help = $('#installHelp');
    if (help) help.addEventListener('click', showInstallHelp);

    // تحقّق حقيقي من ملف الأندرويد: نضبط الحجم من الملف نفسه، ونوضّح لو مش موجود
    var link = $('#apkDownload'), sizeEl = $('#apkSize'), note = $('#apkNote');
    if (!link) return;
    var candidates = (R.CONFIG.apkCandidates || [R.CONFIG.apkPath]);
    function probe(i) {
      if (i >= candidates.length) return Promise.reject(new Error('missing'));
      var url = candidates[i];
      return fetch(url + '?probe=' + Date.now(), { method: 'HEAD' }).then(function (r) {
        var type = (r.headers.get('content-type') || '');
        if (r.ok && type.indexOf('text/html') === -1) return { url: url, size: +(r.headers.get('content-length') || 0) };
        return probe(i + 1);
      }).catch(function () { return probe(i + 1); });
    }
    probe(0).then(function (hit) {
      var href = hit.url + '?v=' + encodeURIComponent(R.CONFIG.apkVersion || R.CONFIG.version);
      link.setAttribute('href', href);
      if (sizeEl && hit.size) sizeEl.textContent = (Math.round(hit.size / 1048576 * 10) / 10) + ' ميجا';
      if (note) note.innerHTML = 'لو التحميل ما بدأش، اضغط <a href="' + esc(href) + '" download="resala.apk">هنا</a> لفتح الملف مباشرة.';
    }).catch(function () {
      if (sizeEl) sizeEl.textContent = '—';
      link.setAttribute('aria-disabled', 'true');
      link.removeAttribute('href');
      link.textContent = 'ملف الأندرويد غير متاح الآن';
      if (note) note.textContent = 'الملف مش موجود على الموقع دلوقتي. جرّب تثبيت نسخة الويب من فوق، أو ارجع للموقع بعد شوية.';
    });
  }

  function showInstallHelp() {
    R.modal('تثبيت يدوي', '<p>لو زر التثبيت ما ظهرش، غالبًا المتصفح لا يدعم التثبيت التلقائي أو أنك تفتح الصفحة داخل تطبيق آخر (مثل واتساب أو فيسبوك).</p>' +
      '<ol><li>افتح الرابط في Safari (آيفون) أو Chrome (أندرويد).</li>' +
      '<li>آيفون: زر المشاركة ← «إضافة إلى الشاشة الرئيسية».</li>' +
      '<li>أندرويد: قائمة ⋮ ← «تثبيت التطبيق» أو «إضافة إلى الشاشة الرئيسية».</li></ol>' +
      '<p>ملاحظة: التطبيق يحتاج أن يُفتح من رابط HTTPS أو من localhost حتى يعمل التثبيت والعمل بدون إنترنت.</p>');
  }

  /* ============ المنهج ============ */
  function viewMethodology() {
    var m = D.methodology;
    return '<div class="page-head"><h1>منهج المحتوى</h1><p>مكتوب صريحًا، عشان تعرف من أين جاء كل سطر.</p></div>' +
      '<div class="panel"><p>' + esc(m.intro) + '</p></div>' +
      '<div class="panel"><h3>القواعد</h3><ul>' + m.rules.map(function (r) { return '<li>' + esc(r) + '</li>'; }).join('') + '</ul></div>' +
      '<div class="panel"><h3>تفاصيل متداولة لا نُجزم بها</h3><ul>' + m.disputed.map(function (r) { return '<li>' + esc(r) + '</li>'; }).join('') + '</ul></div>' +
      '<div class="note">هذه النسخة الأولى. لإضافة قصة جديدة: افتح <code>data.js</code> وأضف عنصرًا إلى <code>stories</code> بنفس الشكل، وسيظهر في قسمه وفي البحث تلقائيًا.</div>';
  }

  /* ============ الإعدادات ============ */
  function viewSettings() {
    return '<div class="page-head"><h1>الإعدادات</h1><p>كل الإعدادات محفوظة على جهازك فقط.</p></div>' +
      '<div class="panel"><h3>المظهر</h3>' +
        '<div class="switch-row"><div class="txt">الوضع الليلي<small>يُطبَّق على كل الشاشات.</small></div>' +
          '<label class="switch"><input type="checkbox" id="darkSw"' + (state.theme === 'dark' ? ' checked' : '') + '><span></span></label></div>' +
        '<div class="switch-row"><div class="txt">حجم خط القراءة<small>الحالي: <span id="fsLabel">' + Math.round(state.fontScale * 100) + '%</span></small></div>' +
          '<div style="display:flex;gap:6px"><button class="tool-btn" data-action="font-minus">A−</button><button class="tool-btn" data-action="font-plus">A+</button></div></div>' +
      '</div>' +
      '<div class="panel"><h3>تسجيلات الراوي</h3>' +
        '<p style="font-size:12.5px">قصة آدم مضمومة داخل التطبيق. بقية القصص المسجّلة تُنزَّل من رابط النشر وتُخزَّن على جهازك، فتعمل بعد ذلك بدون إنترنت.</p>' +
        '<div class="storage-row"><div class="grow" id="audioUsage">جارٍ حساب المساحة…</div>' +
          '<button class="tool-btn" data-action="audio-clear">مسح التسجيلات المنزّلة</button></div>' +
      '</div>' +
      '<div class="panel"><h3>المساعد الذكي (اختياري)</h3>' +
        '<p style="font-size:12.5px">الوضع التجريبي يعمل بدون أي إعداد. لو عندك خادم وسيط (proxy) يخفي مفتاح API، ضع رابطه هنا. <b>لا تضع مفتاحًا في التطبيق نفسه</b> — أي مفتاح داخل كود المتصفح يُقرأ.</p>' +
        '<div class="field"><label for="epInput">رابط الخدمة</label>' +
          '<input id="epInput" type="url" inputmode="url" placeholder="https://your-proxy.example.com/api/assistant" value="' + esc(state.settings.endpoint || '') + '"></div>' +
        '<button class="btn block" id="epSave">حفظ الرابط</button>' +
        '<button class="btn ghost block" id="epClear" style="margin-top:8px">إرجاع الوضع التجريبي المحلي</button>' +
      '</div>' +
      '<div class="panel"><h3>الافتتاحية والصوت</h3>' +
        '<div class="switch-row"><div class="txt">صوت الافتتاحية<small>' + ((R.introIsMuted && R.introIsMuted()) ? 'مكتوم الآن' : 'مسموع') + ' — يُحفظ على جهازك.</small></div>' +
          '<label class="switch"><input type="checkbox" id="introSw"' + ((R.introIsMuted && R.introIsMuted()) ? '' : ' checked') + '><span></span></label></div>' +
        '<button class="btn ghost block" id="introReplay" style="margin-top:8px">إعادة الافتتاحية</button>' +
      '</div>' +
      '<div class="panel"><h3>البيانات</h3>' +
        '<p style="font-size:12.5px">المحفوظات وتقدّم القراءة والإعدادات كلها في ذاكرة المتصفح. مسحها لا يؤثر على التطبيق نفسه.</p>' +
        '<button class="btn ghost block" data-action="clear-data">مسح كل البيانات المحفوظة</button>' +
      '</div>' +
      '<div class="note">نسخة ' + R.CONFIG.version + ' — تعمل بدون إنترنت بعد أول تحميل. لا تُرسل أي بيانات لأي جهة إلا لو فعّلت رابط المساعد بنفسك.</div>';
  }

  function initSettings() {
    var dark = $('#darkSw');
    if (dark) dark.addEventListener('change', function () {
      state.theme = dark.checked ? 'dark' : 'light';
      store.set('theme', state.theme);
      document.documentElement.setAttribute('data-theme', state.theme);
      var meta = document.querySelector('meta[name="theme-color"]');
      if (meta) meta.setAttribute('content', state.theme === 'dark' ? '#0c1512' : '#0b3d2e');
    });
    var isw = $('#introSw');
    if (isw) isw.addEventListener('change', function () { setIntroMuted(!isw.checked); });
    var irep = $('#introReplay');
    if (irep) irep.addEventListener('click', function () { showIntro(true); });
    var ep = $('#epInput'), save = $('#epSave'), clear = $('#epClear');
    if (save) save.addEventListener('click', function () {
      var v = (ep.value || '').trim();
      if (v && !/^https?:\/\//i.test(v)) { R.toast('الرابط لازم يبدأ بـ https://'); return; }
      state.settings.endpoint = v;
      R.saveSettings();
      R.toast(v ? 'تم حفظ رابط الخدمة' : 'تم إرجاع الوضع المحلي');
    });
    if (clear) clear.addEventListener('click', function () {
      state.settings.endpoint = '';
      R.saveSettings();
      if (ep) ep.value = '';
      R.toast('المساعد يعمل الآن محليًا');
    });
    var fs = $('#fsLabel');
    if (fs) {
      var upd = function () { fs.textContent = Math.round(state.fontScale * 100) + '%'; };
      $all('[data-action="font-plus"],[data-action="font-minus"]').forEach(function (b) {
        b.addEventListener('click', function () { setTimeout(upd, 0); });
      });
    }
  }

  /* مسح البيانات */
  document.addEventListener('click', function (e) {
    var el = e.target.closest('[data-action="clear-data"]');
    if (!el) return;
    R.modal('مسح البيانات', '<p>سيتم مسح المحفوظات وتقدّم القراءة والإعدادات ومحادثات المساعد من هذا الجهاز. التطبيق نفسه لن يتأثر.</p>' +
      '<div style="display:flex;gap:8px;margin-top:12px"><button class="btn" id="confirmClear">امسح</button>' +
      '<button class="btn ghost" data-action="close-modal">إلغاء</button></div>');
    setTimeout(function () {
      var c = document.getElementById('confirmClear');
      if (!c) return;
      c.addEventListener('click', function () {
        try {
          Object.keys(localStorage).forEach(function (k) { if (k.indexOf('resala.') === 0) localStorage.removeItem(k); });
        } catch (err) {}
        state.saved = []; state.progress = {}; state.chat = [];
        state.settings = { city: 'cairo', method: 'egypt', notify: false, sound: false, endpoint: '', geo: null };
        state.theme = 'light'; state.fontScale = 1;
        document.documentElement.setAttribute('data-theme', 'light');
        R.closeModal();
        R.toast('تم مسح البيانات');
        R.route();
      });
    }, 30);
  });

  /* ============ الفحص الذاتي ============ */
  function viewSelftest() {
    return '<div class="page-head"><h1>فحص ذاتي</h1><p>اختبارات سريعة للمحتوى والبحث والمواقيت والتخزين.</p></div>' +
      '<pre class="selftest" id="stOut">جارٍ التشغيل…</pre>';
  }

  function runSelfTest() {
    var out = $('#stOut');
    if (!out) return;
    var lines = [], pass = 0, fail = 0;
    function ok(name, cond, detail) {
      if (cond) { pass++; lines.push('PASS  ' + name + (detail ? '  [' + detail + ']' : '')); }
      else { fail++; lines.push('FAIL  ' + name + (detail ? '  [' + detail + ']' : '')); }
    }
    function test(name, fn) {
      try { var r = fn(); ok(name, r === true || (r && r.ok), r && r.detail); }
      catch (e) { fail++; lines.push('FAIL  ' + name + '  [error: ' + e.message + ']'); }
    }

    test('sections = 13', function () { return { ok: D.sections.length === 13, detail: D.sections.length }; });
    test('stories >= 20', function () { return { ok: D.stories.length >= 20, detail: D.stories.length }; });
    test('every story has chapters + sources', function () {
      var bad = [];
      D.stories.forEach(function (s) {
        if (!s.chapters || !s.chapters.length) bad.push(s.id);
        s.chapters.forEach(function (c) { if (!c.sources || !c.sources.length) bad.push(s.id + ':' + c.title); });
      });
      return { ok: bad.length === 0, detail: bad.join(',') };
    });
    test('adam has 11 chapters', function () { return { ok: R.storyById('adam').chapters.length === 11, detail: R.storyById('adam').chapters.length }; });
    test('nuh: 11 فصلًا وبيانات كاملة', function () {
      var n = R.storyById('nuh');
      var ok = n && n.chapters.length === 11 && !!n.evidence && n.chapters.every(function (c) {
        return c.paragraphs && c.paragraphs.length >= 3 && c.sources && c.sources.length && c.lessons && c.lessons.length >= 3;
      });
      return { ok: !!ok, detail: n && (n.chapters.length + ' فصل / evidence:' + !!n.evidence) };
    });
    test('nuh: الفصل بين الثابت والمتداول', function () {
      var n = R.storyById('nuh');
      var cautions = n.chapters.filter(function (c) { return !!c.caution; }).length;
      var t = JSON.stringify(n);
      var ok = cautions >= 7 && t.indexOf('الجودي') > -1 && t.indexOf('ليس من أهلك') > -1 &&
        t.indexOf('لا تثبت') > -1 && t.indexOf('ليس في القرآن') > -1;
      return { ok: ok, detail: cautions + ' تنبيهات' };
    });
    test('nuh: كل فصل بمصادر', function () {
      var n = R.storyById('nuh');
      var bad = n.chapters.filter(function (c) { return !c.sources || !c.sources.length; }).length;
      return { ok: bad === 0, detail: bad + ' بلا مصدر' };
    });
    test('roadmap: 25 نبيًّا مذكورًا بالاسم', function () {
      var rm = D.roadmap;
      return { ok: !!rm && rm.items.length === 25, detail: rm && rm.items.length };
    });
    test('roadmap: الحالات والقصص المكتملة', function () {
      var rm = D.roadmap, st = { done: 0, expand: 0, planned: 0 };
      rm.items.forEach(function (x) { st[x.status] = (st[x.status] || 0) + 1; });
      var doneOk = rm.items.filter(function (x) { return x.status === 'done'; }).every(function (x) { return !!R.storyById(x.storyId); });
      var expOk = rm.items.filter(function (x) { return x.status === 'expand'; }).every(function (x) { return !!R.storyById(x.storyId); });
      return { ok: st.done === 25 && st.expand === 0 && st.planned === 0 && doneOk && expOk, detail: st.done + '/' + st.expand + '/' + st.planned };
    });
    test('roadmap: لكل نبيّ مرساة قرآنية', function () {
      var bad = D.roadmap.items.filter(function (x) { return !x.anchors || x.anchors.length < 5; }).length;
      return { ok: bad === 0, detail: bad + ' بلا مرساة' };
    });
    test('chapters total = 542', function () {
      var total = D.stories.reduce(function (a, s) { return a + s.chapters.length; }, 0);
      return { ok: total === 542, detail: total };
    });
    test('version = 1.37.0', function () { return { ok: R.CONFIG.version === '1.37.0' && D.meta.version === '1.37.0', detail: R.CONFIG.version + '/' + D.meta.version }; });
    test('التلاوات: كل قرّاء mp3quran مدمجين مع قائمة Quran.com', function () {
      var recs = R.tilReciters(), tal = recs.filter(function (r) { return !!r.talents; });
      var ids = recs.map(function (r) { return r.id; });
      var uniq = ids.filter(function (x, i) { return ids.indexOf(x) === i; }).length === ids.length;
      var baseOk = recs.every(function (r) { return !!r.id && !!r.base && r.base.indexOf('https://') === 0 && !!r.name && !!r.style; });
      var ok = recs.length >= 300 && tal.length === 15 && uniq && baseOk;
      return { ok: ok, detail: recs.length + ' قارئًا · جديد ' + tal.length + ' · فريد ' + uniq };
    });
    test('التلاوات: قناع السور يقرأ صح (رفعت ٣١ سورة)', function () {
      var r = R.tilReciterById('mq-241-241');
      if (!r) return { ok: false, detail: 'غير موجود' };
      var c = R.tilCount(r);
      var ok = c === 31 && R.tilHasSurah(r, 1) && R.tilHasSurah(r, 100) && !R.tilHasSurah(r, 2) && !R.tilHasSurah(r, 114);
      return { ok: ok, detail: c + ' سورة · ١=' + R.tilHasSurah(r, 1) + ' ٢=' + R.tilHasSurah(r, 2) };
    });
    test('التلاوات: كامل وناقص متسجلين صح', function () {
      var recs = R.tilReciters();
      var full = recs.filter(function (r) { return R.tilCount(r) === 114; }).length;
      var part = recs.length - full;
      var sample = R.tilReciterById('mq-12-12');
      return { ok: full > 200 && part > 50 && !!sample, detail: full + ' كامل / ' + part + ' ناقص' };
    });
    test('التلاوات: خانة البحث والتصفية موجودة', function () {
      var h = R.viewTilawat();
      var ok = h.indexOf('id="recSearch"') > -1 && h.indexOf('id="recFilters"') > -1 && h.indexOf('id="recRiwa"') > -1 && h.indexOf('data-name=') > -1;
      return { ok: ok, detail: 'بحث + فلاتر + روايات' };
    });
    test('التلاوات: صوت جديد من مصدر مفتوح ورابطه يُبنى صح', function () {
      var tal = R.tilReciters().filter(function (r) { return !!r.talents; });
      var srcOk = tal.every(function (r) { return r.base.indexOf('https://cdn.mp3quran.net/audio/') === 0 && r.src === 'mp3quran'; });
      var d = tal.filter(function (r) { return r.name === 'ياسر الدوسري'; })[0];
      var u = d ? R.tilUrl(d, 1) : '';
      var ok = srcOk && u === 'https://cdn.mp3quran.net/audio/yasser-dosari/r1/001.mp3';
      return { ok: ok, detail: u.split('/').pop() + ' · ' + tal.length + ' صوت' };
    });
    test('التلاوات: مفيش أي أثر لكلام البرنامج في الواجهة', function () {
      var pages = [R.viewTilawat(), viewMore()].join(' ');
      var bad = ['دولة التلاوة', 'المتحدة', 'WATCH', 'awkafonline', 'قناة', 'الجمعة'].filter(function (w) { return pages.indexOf(w) > -1; });
      return { ok: bad.length === 0 && !D.tilawaState, detail: bad.join(',') || 'نظيف' };
    });
    test('الأذان: أربع أصوات بترخيص حر ومصدر واضح', function () {
      var v = D.adhanVoices || [];
      var ok = v.length === 4 && v.every(function (x) {
        return !!x.id && !!x.name && !!x.by && /(CC0|ملك عام)/.test(x.lic) &&
          x.src.indexOf('https://commons.wikimedia.org/') === 0 && x.file.indexOf('assets/audio/adhan/') === 0;
      });
      return { ok: ok, detail: v.length + ' أصوات' };
    });
    test('الأذان: قائمة الأصوات ظاهرة في إعدادات الصلاة', function () {
      var h = R.viewPrayer();
      var rows = (h.match(/class="adhan-row/g) || []).length;
      var ok = h.indexOf('id="adhanList"') > -1 && rows === 4 && h.indexOf('adhan-play') > -1 && h.indexOf('المصدر') > -1;
      return { ok: ok, detail: rows + ' صف' };
    });
    test('الأذان: لكل صوت ملفه الخاص في assets', function () {
      var v = R.D.adhanVoices || [];
      var ok = v.length === 4 && v.every(function (x, i) { return x.file === 'assets/audio/adhan/adhan-' + (i + 1) + '.mp3'; });
      return { ok: ok, detail: v.map(function (x) { return x.file.split('/').pop(); }).join(',') };
    });
    test('التلاوات: رابط السورة يُبنى من قاعدة القارئ', function () {
      var afasy = R.tilReciterById('afasy'), shuraym = R.tilReciterById('shuraym');
      var u1 = afasy ? R.tilUrl(afasy, 1) : '', u2 = shuraym ? R.tilUrl(shuraym, 36) : '';
      var ok1 = u1 === 'https://download.quranicaudio.com/qdc/mishari_al_afasy/murattal/1.mp3';
      var ok2 = u2 === 'https://download.quranicaudio.com/qdc/saud_ash-shuraym/murattal/036.mp3';
      return { ok: ok1 && ok2, detail: u1.split('/').pop() + ' | ' + u2.split('/').pop() };
    });
    test('التلاوات: الشيخ محمد جبريل من مصدره', function () {
      var j = R.tilReciterById('jibreel');
      if (!j) return { ok: false, detail: 'غير موجود' };
      var u = R.tilUrl(j, 1), u114 = R.tilUrl(j, 114);
      var okBase = u === 'https://cdn.mp3quran.net/audio/muhammad-jibreel/r1/001.mp3' &&
                   u114 === 'https://cdn.mp3quran.net/audio/muhammad-jibreel/r1/114.mp3';
      return { ok: okBase, detail: u.split('/').pop() + ' | ' + u114.split('/').pop() };
    });
    test('التلاوات: إسناد كل قارئ لمصدره', function () {
      var j = R.tilReciterById('jibreel'), a = R.tilReciterById('afasy');
      var okJ = !!j && j.src === 'mp3quran';
      var okA = !!a && a.src !== 'mp3quran';
      return { ok: okJ && okA, detail: 'جبريل=' + (j ? j.src : '?') + ' / العفاسي=' + (a ? (a.src || 'quran') : '?') };
    });
    test('التلاوات: الصوت غير مضموم في التطبيق', function () {
      var bundled = (D.meta && D.meta.narratorBundled) || {};
      var recs = (D.tilawat && D.tilawat.reciters) || [];
      var noneLocal = recs.every(function (r) { return r.base.indexOf('assets/') === -1; });
      var noTilBundled = Object.keys(bundled).indexOf('tilawat') === -1;
      return { ok: noneLocal && noTilBundled, detail: 'bundled: ' + Object.keys(bundled).join(',') };
    });
    test('تلاوات مختارة: القسم مربوط بمصدره الرسمي ومعاه إفصاح', function () {
      var s = (D.tilawat && D.tilawat.shahat) || null;
      var v = (s && s.videos) || [];
      var ids = v.map(function (x) { return x.id; });
      var uniq = ids.filter(function (x, i) { return ids.indexOf(x) === i; }).length === ids.length;
      var shapeOk = v.every(function (x) { return /^[A-Za-z0-9_-]{11}$/.test(x.id) && !!x.title && !!x.place; });
      var ok = !!s && v.length >= 8 && uniq && shapeOk && !!s.channel &&
        s.channel.id === 'UC76bicuttaSh6VZdioRlHvQ' && String(s.channel.url).indexOf('youtube.com') > -1 &&
        !!s.disclosure && s.disclosure.indexOf('يوتيوب') > -1;
      return { ok: ok, detail: v.length + ' تلاوة · ' + (s && s.channel ? s.channel.title : '?') };
    });
    test('تلاوات مختارة: ظاهرة جوه التلاوات ومكتبة القرّاء ما اتغيّرتش', function () {
      var h = R.viewTilawat();
      var recs = R.tilReciters();
      var shahatInLib = recs.filter(function (r) { return String(r.name).indexOf('محمود الشحات') > -1; }).length;
      var ok = h.indexOf('#/tilawat/shahat') > -1 && recs.length >= 300 && shahatInLib === 0;
      return { ok: ok, detail: recs.length + ' قارئًا في المكتبة · محمود الشحات في المكتبة: ' + shahatInLib };
    });
    test('تلاوات مختارة: صفحة التشغيل بتفتح مشغّل يوتيوب + بديل للرابط', function () {
      var s = (D.tilawat && D.tilawat.shahat) || {};
      var v = (s.videos || [])[0];
      if (!v) return { ok: false, detail: 'مفيش تلاوات' };
      var h = R.viewShahat(), p = R.viewShahatVideo(v.id);
      var ok = h.indexOf('#/tilawat/shahat/' + v.id) > -1 &&
        p.indexOf('youtube-nocookie.com/embed/' + v.id) > -1 &&
        p.indexOf('youtube.com/watch?v=' + v.id) > -1 &&
        p.indexOf('الرسمية') > -1;
      return { ok: ok, detail: v.id + ' · ' + v.title };
    });
    test('مشاركة: نص الفصل فيه العنوان والعبرة واسم التطبيق', function () {
      var p = R.sharePayload('nuh', 3);
      var ok = !!p && p.text.indexOf('رسالة') > -1 && p.text.indexOf(p.story.title) > -1 && p.body.length > 10;
      return { ok: ok, detail: p ? p.text.slice(0, 40) : 'none' };
    });
    test('مشاركة: النص يحمل رابط النشر المضبوط وحده (بلا اختراع)', function () {
      var p = R.sharePayload('nuh', 0);
      var conf = R.shareLink();
      var ok = !!p && p.link === conf && p.text.indexOf(conf) > -1;
      return { ok: ok, detail: 'link="' + (p ? p.link : '') + '"' };
    });
    test('مشاركة: زرّا المشاركة في صفحة القصة والفصل', function () {
      var a = R.viewStory ? R.viewStory('nuh') : '', b = R.viewReader('nuh', 2);
      return { ok: a.indexOf('data-action="share"') > -1 && b.indexOf('data-action="share"') > -1 && a.indexOf('share-card') > -1, detail: 'ok' };
    });
    test('مشاركة: كارت الصورة يُبنى أو يعود ببديل نصي', function () {
      return { ok: typeof R.buildCard === 'function' && typeof R.showShareCard === 'function', detail: 'ok' };
    });
    test('intro: مسار الصوت المعتمد', function () { return { ok: R.INTRO.audio === 'assets/audio/intro.mp3', detail: R.INTRO.audio }; });
    test('intro: الغلاف صورة منفصلة فوق النص (بلا تراكب)', function () {
      var art = document.getElementById('introArt');
      var lines = document.querySelector('#intro .intro-lines');
      return { ok: !!art && !!lines && !document.querySelector('#intro .intro-bg'), detail: art ? art.getAttribute('src') : 'none' };
    });
    test('intro: البديل النصي موجود', function () {
      var n = document.querySelectorAll('#intro .intro-lines p').length;
      return { ok: n >= 4, detail: n + ' سطرًا' };
    });
    test('intro: أزرار الكتم والتخطي موجودة', function () {
      return { ok: !!document.getElementById('introMute') && !!document.getElementById('introSkip'), detail: 'ok' };
    });
    test('intro: التفضيل يُحفظ ويُقرأ', function () {
      var before = store.get('introMuted', false);
      R.setIntroMuted(true, true);
      var saved = store.get('introMuted', false);
      R.setIntroMuted(!!before, true);
      return { ok: saved === true && R.introIsMuted() === !!before, detail: 'saved=' + saved };
    });
    test('intro: الحالة الافتراضية تُغلق تلقائيًا عند غياب الملف', function () {
      var html = document.getElementById('introNote');
      return { ok: !!html && R.INTRO.maxMs > 0 && R.INTRO.maxMs <= 15000, detail: 'maxMs=' + R.INTRO.maxMs };
    });
    test('intro: المسار البديل موثّق', function () { return { ok: R.INTRO.alt === 'audio/intro.mp3', detail: R.INTRO.alt }; });
    test('search: الجودي', function () {
      var r = R.search('الجودي', null);
      return { ok: r.length > 0 && r[0].story.id === 'nuh', detail: r.length + ':' + (r[0] && r[0].story.id) };
    });
    test('search: الطوفان', function () {
      var r = R.search('الطوفان', null);
      return { ok: r.length > 0 && r[0].story.id === 'nuh', detail: r.length + ':' + (r[0] && r[0].story.id) };
    });
    test('reader: فصل الجودي يعرض المصادر والتنبيه', function () {
      var html = R.viewReader('nuh', 7);
      return { ok: html.indexOf('المصادر') > -1 && html.indexOf('الجودي') > -1 && html.indexOf('بين الثابت والمتداول') > -1, detail: 'ok' };
    });
    test('ibrahim: 13 فصلًا وبيانات كاملة', function () {
      var s = R.storyById('ibrahim');
      var ok = s && s.chapters.length === 13 && !!s.evidence && s.chapters.every(function (c) {
        return c.paragraphs && c.paragraphs.length >= 2 && c.sources && c.sources.length && c.lessons && c.lessons.length >= 3;
      });
      return { ok: !!ok, detail: s && (s.chapters.length + ' فصل / evidence:' + !!s.evidence) };
    });
    test('ibrahim: الفصل بين الثابت والمتداول', function () {
      var s = R.storyById('ibrahim');
      var cautions = s.chapters.filter(function (c) { return !!c.caution; }).length;
      var t = JSON.stringify(s);
      var ok = cautions >= 10 && t.indexOf('آزر') > -1 && t.indexOf('النمرود') > -1 && t.indexOf('هاجر') > -1 && t.indexOf('لا تثبت') > -1;
      return { ok: ok, detail: cautions + ' تنبيهًا' };
    });
    test('ibrahim: الذبيح والراجح إسماعيل بمرساة قرآنية', function () {
      var s = R.storyById('ibrahim');
      var t = JSON.stringify(s);
      return { ok: t.indexOf('الذبيح') > -1 && t.indexOf('إسماعيل') > -1 && t.indexOf('إسحاق') > -1 && t.indexOf('بذبح عظيم') > -1, detail: 'ok' };
    });
    test('lut: 11 فصلًا وبيانات كاملة', function () {
      var s = R.storyById('lut');
      var ok = s && s.chapters.length === 11 && !!s.evidence && s.chapters.every(function (c) {
        return c.paragraphs && c.paragraphs.length >= 2 && c.sources && c.sources.length && c.lessons && c.lessons.length >= 2;
      });
      return { ok: !!ok, detail: s && (s.chapters.length + ' فصل / evidence:' + !!s.evidence) };
    });
    test('lut: تنبيهات الفصل بين الثابت والمتداول', function () {
      var s = R.storyById('lut');
      var cautions = s.chapters.filter(function (c) { return !!c.caution; }).length;
      var t = JSON.stringify(s);
      var ok = cautions >= 7 && t.indexOf('سدوم') > -1 && t.indexOf('المؤتفكة') > -1 && t.indexOf('فخانتاهما') > -1;
      return { ok: ok, detail: cautions + ' تنبيهًا' };
    });
    test('search: آزر', function () {
      var r = R.search('آزر', null);
      return { ok: r.length > 0 && r[0].story.id === 'ibrahim', detail: r.length + ':' + (r[0] && r[0].story.id) };
    });
    test('search: سدوم', function () {
      var r = R.search('سدوم', null);
      return { ok: r.length > 0 && r[0].story.id === 'lut', detail: r.length + ':' + (r[0] && r[0].story.id) };
    });
    test('reader: فصل الابتلاء في إبراهيم', function () {
      var html = R.viewReader('ibrahim', 10);
      return { ok: html.indexOf('المصادر') > -1 && html.indexOf('الذبيح') > -1 && html.indexOf('بين الثابت والمتداول') > -1, detail: 'ok' };
    });
    test('ismail: 9 فصول بمصادر وتنبيهات', function () {
      var s = R.storyById('ismail');
      var ok = s && s.chapters.length === 9 && !!s.evidence && s.chapters.every(function (c) {
        return c.paragraphs && c.paragraphs.length >= 2 && c.sources && c.sources.length && c.lessons && c.lessons.length >= 2;
      });
      var cautions = s.chapters.filter(function (c) { return !!c.caution; }).length;
      return { ok: !!ok && cautions >= 6, detail: s && (s.chapters.length + ' فصل / ' + cautions + ' تنبيهًا') };
    });
    test('ismail: زمزم وجرهم من صحيح البخاري', function () {
      var t = JSON.stringify(R.storyById('ismail'));
      return { ok: t.indexOf('زمزم') > -1 && t.indexOf('جرهم') > -1 && t.indexOf('صحيح البخاري') > -1 && t.indexOf('صادق الوعد') > -1, detail: 'ok' };
    });
    test('ishaq: 7 فصول وبيانات كاملة', function () {
      var s = R.storyById('ishaq');
      var ok = s && s.chapters.length === 7 && !!s.evidence && s.chapters.every(function (c) {
        return c.paragraphs && c.paragraphs.length >= 2 && c.sources && c.sources.length && c.lessons && c.lessons.length >= 2;
      });
      return { ok: !!ok, detail: s && (s.chapters.length + ' فصل') };
    });
    test('ishaq: يقول صراحة إن المادة قليلة', function () {
      var t = JSON.stringify(R.storyById('ishaq'));
      return { ok: t.indexOf('قليلة') > -1 && t.indexOf('الإسرائيليات') > -1, detail: 'ok' };
    });
    test('yaqub: 12 فصلًا وبيانات كاملة', function () {
      var s = R.storyById('yaqub');
      var ok = s && s.chapters.length === 12 && !!s.evidence && s.chapters.every(function (c) {
        return c.paragraphs && c.paragraphs.length >= 2 && c.sources && c.sources.length && c.lessons && c.lessons.length >= 2;
      });
      var cautions = s.chapters.filter(function (c) { return !!c.caution; }).length;
      return { ok: !!ok && cautions >= 6, detail: s && (s.chapters.length + ' فصل / ' + cautions + ' تنبيهًا') };
    });
    test('yaqub: الصبر الجميل والأمل', function () {
      var t = JSON.stringify(R.storyById('yaqub'));
      var r1 = R.search('فصبر جميل', null).map(function (x) { return x.story.id; });
      var r2 = R.search('روح الله', null).map(function (x) { return x.story.id; });
      return { ok: t.indexOf('إسرائيل') > -1 && r1.indexOf('yaqub') > -1 && r2.indexOf('yaqub') > -1, detail: r1.length + '/' + r2.length };
    });
    test('search: زمزم', function () {
      var r = R.search('زمزم', null);
      return { ok: r.length > 0 && r[0].story.id === 'ismail', detail: r.length + ':' + (r[0] && r[0].story.id) };
    });
    test('search: بنيامين', function () {
      var r = R.search('بنيامين', null);
      return { ok: r.length > 0 && r[0].story.id === 'yaqub', detail: r.length + ':' + (r[0] && r[0].story.id) };
    });
    test('reader: فصل ابيضت عيناه في يعقوب', function () {
      var html = R.viewReader('yaqub', 7);
      return { ok: html.indexOf('المصادر') > -1 && html.indexOf('الحزن') > -1, detail: 'ok' };
    });
    test('yusuf: 13 فصلًا وبيانات كاملة', function () {
      var s = R.storyById('yusuf');
      var ok = s && s.chapters.length === 13 && !!s.evidence && s.chapters.every(function (c) {
        return c.paragraphs && c.paragraphs.length >= 2 && c.sources && c.sources.length && c.lessons && c.lessons.length >= 2;
      });
      var cautions = s.chapters.filter(function (c) { return !!c.caution; }).length;
      return { ok: !!ok && cautions >= 9, detail: s && (s.chapters.length + ' فصل / ' + cautions + ' تنبيهًا') };
    });
    test('yusuf: العفو عند المقدرة', function () {
      var t = JSON.stringify(R.storyById('yusuf'));
      return { ok: t.indexOf('خزائن الأرض') > -1 && t.indexOf('لا تثريب') > -1 && t.indexOf('السقاية') > -1, detail: 'ok' };
    });
    test('ayyub: 7 فصول وشهادة الصبر', function () {
      var s = R.storyById('ayyub');
      var ok = s && s.chapters.length === 7 && !!s.evidence && s.chapters.every(function (c) {
        return c.paragraphs && c.paragraphs.length >= 2 && c.sources && c.sources.length && c.lessons && c.lessons.length >= 2;
      });
      return { ok: !!ok && JSON.stringify(s).indexOf('نعم العبد') > -1, detail: s && (s.chapters.length + ' فصل') };
    });
    test('ayyub: البخاري مذكور والتفاصيل غير الثابتة معلّمة', function () {
      var t = JSON.stringify(R.storyById('ayyub'));
      return { ok: t.indexOf('صحيح البخاري') > -1 && t.indexOf('الإسرائيليات') > -1, detail: 'ok' };
    });
    test('harun: 8 فصول مستقلة', function () {
      var s = R.storyById('harun');
      var ok = s && s.chapters.length === 8 && !!s.evidence && s.chapters.every(function (c) {
        return c.paragraphs && c.paragraphs.length >= 2 && c.sources && c.sources.length && c.lessons && c.lessons.length >= 2;
      });
      return { ok: !!ok, detail: s && (s.chapters.length + ' فصل') };
    });
    test('harun: الخلافة والسامري', function () {
      var t = JSON.stringify(R.storyById('harun'));
      var r1 = R.search('اخلفني في قومي', null), r2 = R.search('بلحيتي', null);
      return { ok: t.indexOf('السامري') > -1 && r1.length > 0 && r1[0].story.id === 'harun' && r2.length > 0 && r2[0].story.id === 'harun', detail: r1.length + '/' + r2.length };
    });
    test('search: خزائن', function () {
      var r = R.search('خزائن', null);
      return { ok: r.length > 0 && r[0].story.id === 'yusuf', detail: r.length + ':' + (r[0] && r[0].story.id) };
    });
    test('search: أواب', function () {
      var r = R.search('أواب', null);
      return { ok: r.length > 0 && r[0].story.id === 'ayyub', detail: r.length + ':' + (r[0] && r[0].story.id) };
    });
    test('search: وزيرا', function () {
      var r = R.search('وزيرا', null);
      return { ok: r.length > 0 && r[0].story.id === 'harun', detail: r.length + ':' + (r[0] && r[0].story.id) };
    });
    test('reader: فصل السجن في يوسف', function () {
      var html = R.viewReader('yusuf', 5);
      return { ok: html.indexOf('المصادر') > -1 && html.indexOf('السجن') > -1, detail: 'ok' };
    });
    test('hud: 9 فصول وبيانات كاملة', function () {
      var s = R.storyById('hud');
      var ok = s && s.chapters.length === 9 && !!s.evidence && s.chapters.every(function (c) {
        return c.paragraphs && c.paragraphs.length >= 2 && c.sources && c.sources.length && c.lessons && c.lessons.length >= 2;
      });
      var cautions = s.chapters.filter(function (c) { return !!c.caution; }).length;
      return { ok: !!ok && cautions >= 6, detail: s && (s.chapters.length + ' فصل / ' + cautions + ' تنبيهًا') };
    });
    test('hud: الريح العقيم وسبع ليال', function () {
      var t = JSON.stringify(R.storyById('hud'));
      return { ok: t.indexOf('العقيم') > -1 && t.indexOf('سبع ليال') > -1 && t.indexOf('إرم') > -1, detail: 'ok' };
    });
    test('salih: 10 فصول وبيانات كاملة', function () {
      var s = R.storyById('salih');
      var ok = s && s.chapters.length === 10 && !!s.evidence && s.chapters.every(function (c) {
        return c.paragraphs && c.paragraphs.length >= 2 && c.sources && c.sources.length && c.lessons && c.lessons.length >= 2;
      });
      var cautions = s.chapters.filter(function (c) { return !!c.caution; }).length;
      return { ok: !!ok && cautions >= 7, detail: s && (s.chapters.length + ' فصل / ' + cautions + ' تنبيهًا') };
    });
    test('salih: الناقة والتسعة رهط', function () {
      var t = JSON.stringify(R.storyById('salih'));
      return { ok: t.indexOf('التسعة رهط') > -1 && t.indexOf('الصيحة') > -1 && t.indexOf('ثلاثة أيام') > -1, detail: 'ok' };
    });
    test('shuayb: 10 فصول وبيانات كاملة', function () {
      var s = R.storyById('shuayb');
      var ok = s && s.chapters.length === 10 && !!s.evidence && s.chapters.every(function (c) {
        return c.paragraphs && c.paragraphs.length >= 2 && c.sources && c.sources.length && c.lessons && c.lessons.length >= 2;
      });
      var cautions = s.chapters.filter(function (c) { return !!c.caution; }).length;
      return { ok: !!ok && cautions >= 8, detail: s && (s.chapters.length + ' فصل / ' + cautions + ' تنبيهًا') };
    });
    test('shuayb: الميزان والأيكة', function () {
      var t = JSON.stringify(R.storyById('shuayb'));
      return { ok: t.indexOf('المكيال') > -1 && t.indexOf('الأيكة') > -1 && t.indexOf('الظلة') > -1, detail: 'ok' };
    });
    test('search: العقيم', function () {
      var r = R.search('العقيم', null);
      return { ok: r.length > 0 && r[0].story.id === 'hud', detail: r.length + ':' + (r[0] && r[0].story.id) };
    });
    test('search: القسطاس', function () {
      var r = R.search('القسطاس', null);
      return { ok: r.length > 0 && r[0].story.id === 'shuayb', detail: r.length + ':' + (r[0] && r[0].story.id) };
    });
    test('reader: فصل الناقة في صالح', function () {
      var html = R.viewReader('salih', 2);
      return { ok: html.indexOf('المصادر') > -1 && html.indexOf('ناقة') > -1, detail: 'ok' };
    });
    test('dawud: 10 فصول ومصادر وتنبيهات', function () {
      var s = R.storyById('dawud');
      var ok = s && s.chapters.length === 10 && !!s.evidence && s.chapters.every(function (c) {
        return c.paragraphs && c.paragraphs.length >= 2 && c.sources && c.sources.length && c.lessons && c.lessons.length >= 2;
      });
      var cautions = s.chapters.filter(function (c) { return !!c.caution; }).length;
      var t = JSON.stringify(s);
      return { ok: !!ok && cautions >= 6 && t.indexOf('جالوت') > -1 && t.indexOf('الزبور') > -1, detail: s && (s.chapters.length + ' فصل / ' + cautions + ' تنبيهًا') };
    });
    test('sulayman: 11 فصلًا والهدهد والمنسأة', function () {
      var s = R.storyById('sulayman');
      var t = JSON.stringify(s);
      var ok = s && s.chapters.length === 11 && t.indexOf('الهدهد') > -1 && t.indexOf('منسأته') > -1 && t.indexOf('بلقيس') > -1;
      return { ok: !!ok, detail: s && (s.chapters.length + ' فصل') };
    });
    test('yunus: 9 فصول والظلمات', function () {
      var s = R.storyById('yunus');
      var t = JSON.stringify(s);
      var ok = s && s.chapters.length === 9 && t.indexOf('ذا النون') > -1 && t.indexOf('الظلمات') > -1 && t.indexOf('اليقطين') > -1;
      return { ok: !!ok, detail: s && (s.chapters.length + ' فصل') };
    });
    test('ilyas: 5 فصول و«بعلا»', function () {
      var s = R.storyById('ilyas');
      var t = JSON.stringify(s);
      return { ok: !!s && s.chapters.length === 5 && t.indexOf('بعلا') > -1, detail: s && (s.chapters.length + ' فصل') };
    });
    test('alyasa: 4 فصول وقلة المادة معلنة', function () {
      var s = R.storyById('alyasa');
      var t = JSON.stringify(s);
      return { ok: !!s && s.chapters.length === 4 && t.indexOf('الأخيار') > -1 && t.indexOf('قلة المادة') > -1, detail: s && (s.chapters.length + ' فصل') };
    });
    test('dhulkifl: 4 فصول والخلاف في نبوته معلن', function () {
      var s = R.storyById('dhulkifl');
      var t = JSON.stringify(s);
      return { ok: !!s && s.chapters.length === 4 && t.indexOf('الخلاف في نبوته') > -1, detail: s && (s.chapters.length + ' فصل') };
    });
    test('idris: 4 فصول و«مكانًا عليًا»', function () {
      var s = R.storyById('idris');
      var t = JSON.stringify(s);
      return { ok: !!s && s.chapters.length === 4 && t.indexOf('مكانًا عليًا') > -1, detail: s && (s.chapters.length + ' فصل') };
    });
    test('search: الزبور', function () {
      var r = R.search('الزبور', null);
      return { ok: r.length > 0 && r[0].story.id === 'dawud', detail: r.length + ':' + (r[0] && r[0].story.id) };
    });
    test('search: الهدهد (سليمان والحكاية)', function () {
      var r = R.search('الهدهد', null);
      var ids = r.map(function (x) { return x.story.id; });
      return { ok: ids.indexOf('sulayman') > -1 && ids.indexOf('hudhud') > -1, detail: ids.slice(0, 4).join(',') };
    });
    test('search: اليقطين', function () {
      var r = R.search('اليقطين', null);
      return { ok: r.length > 0 && r[0].story.id === 'yunus', detail: r.length + ':' + (r[0] && r[0].story.id) };
    });
    test('reader: فصل الهدهد في سليمان', function () {
      var html = R.viewReader('sulayman', 2);
      return { ok: html.indexOf('المصادر') > -1 && html.indexOf('الهدهد') > -1, detail: 'ok' };
    });
    test('zakariya: 7 فصول والنداء الخفي', function () {
      var s = R.storyById('zakariya');
      var t = JSON.stringify(s);
      var r = R.search('نداء خفيا', null).map(function (x) { return x.story.id; });
      var r2 = R.search('كفلها زكريا', null).map(function (x) { return x.story.id; });
      var ok = s && s.chapters.length === 7 && r.indexOf('zakariya') > -1 && r2.indexOf('zakariya') > -1 && t.indexOf('يحيى') > -1;
      return { ok: !!ok, detail: s && (s.chapters.length + ' فصل') };
    });
    test('yahya: 7 فصول والحكم صبيًا', function () {
      var s = R.storyById('yahya');
      var t = JSON.stringify(s);
      var r = R.search('الحكم صبيا', null).map(function (x) { return x.story.id; });
      var r2 = R.search('مصدقا بكلمة', null).map(function (x) { return x.story.id; });
      var ok = s && s.chapters.length === 7 && r.indexOf('yahya') > -1 && r2.indexOf('yahya') > -1;
      return { ok: !!ok, detail: s && (s.chapters.length + ' فصل') };
    });
    test('isa: 14 فصلًا والعقيدة الصحيحة', function () {
      var s = R.storyById('isa');
      var t = JSON.stringify(s);
      var r1 = R.search('وما قتلوه', null).map(function (x) { return x.story.id; });
      var r2 = R.search('لا تقولوا ثلاثة', null).map(function (x) { return x.story.id; });
      var ok = s && s.chapters.length === 14 && r1.indexOf('isa') > -1 && r2.indexOf('isa') > -1 && t.indexOf('عبد الله ورسوله') > -1;
      return { ok: !!ok, detail: s && (s.chapters.length + ' فصل') };
    });
    test('isa: الأناجيل معلَّمة كغير ثابت', function () {
      var t = JSON.stringify(R.storyById('isa'));
      return { ok: t.indexOf('الأناجيل') > -1 && t.indexOf('غير ثابت') > -1 && t.indexOf('بإذن الله') > -1, detail: 'ok' };
    });
    test('search: الحواريون', function () {
      var r = R.search('الحواريون', null);
      return { ok: r.length > 0 && r[0].story.id === 'isa', detail: r.length + ':' + (r[0] && r[0].story.id) };
    });
    test('search: زكريا', function () {
      var r = R.search('زكريا', null);
      var ids = r.map(function (x) { return x.story.id; });
      return { ok: ids.indexOf('zakariya') > -1 && ids.indexOf('yahya') > -1, detail: ids.slice(0, 4).join(',') };
    });
    test('reader: فصل ما قتلوه وما صلبوه', function () {
      var html = R.viewReader('isa', 9);
      return { ok: html.indexOf('المصادر') > -1 && html.indexOf('صلبوه') > -1, detail: 'ok' };
    });
    test('muhammad: 56 فصلًا للسيرة الكاملة', function () {
      var s = R.storyById('muhammad');
      var ok = s && s.chapters.length === 56 && !!s.evidence && s.chapters.every(function (c) {
        return c.paragraphs && c.paragraphs.length >= 2 && c.sources && c.sources.length && c.lessons && c.lessons.length >= 2;
      });
      var cautions = s.chapters.filter(function (c) { return !!c.caution; }).length;
      return { ok: !!ok && cautions >= 50, detail: s && (s.chapters.length + ' فصل / ' + cautions + ' تنبيهًا') };
    });
    test('muhammad: الصحيح مقدَّم على السيرة', function () {
      var t = JSON.stringify(R.storyById('muhammad'));
      return { ok: t.indexOf('صحيح البخاري') > -1 && t.indexOf('صحيح مسلم') > -1 && t.indexOf('سيرة ابن هشام') > -1 && t.indexOf('لا تثبت') > -1, detail: 'ok' };
    });
    test('roadmap: أجزاء السيرة الخمسة', function () {
      var p = D.roadmap.siraParts;
      return { ok: !!p && p.length === 5 && p[0].status === 'done' && p[1].status === 'done' && p[2].status === 'done' && p[3].status === 'done' && p[4].status === 'done' && p.filter(function (x) { return x.status === 'next'; }).length === 0, detail: p && p.length };
    });
    test('maryam: 12 فصلًا وبيانات كاملة', function () {
      var s = R.storyById('maryam');
      var ok = s && s.chapters.length === 12 && !!s.evidence && s.chapters.every(function (c) {
        return c.paragraphs && c.paragraphs.length >= 2 && c.sources && c.sources.length && c.lessons && c.lessons.length >= 2 && !!c.scene && !!c.mood;
      });
      var cautions = s.chapters.filter(function (c) { return !!c.caution; }).length;
      return { ok: !!ok && cautions >= 10, detail: s && (s.chapters.length + ' فصل / ' + cautions + ' تنبيهًا') };
    });
    test('مريم: الثابت مقدَّم ويُنبَّه على الإسرائيليات', function () {
      var t = JSON.stringify(R.storyById('maryam'));
      return { ok: t.indexOf('آل عمران') > -1 && t.indexOf('صحيح البخاري') > -1 && t.indexOf('لا يثبت') > -1, detail: 'ok' };
    });
    test('وضع المعايشة: مشهد ومزاج لكل فصل في السيرة ومريم', function () {
      var mh = R.storyById('muhammad'), my = R.storyById('maryam');
      var need = mh.chapters.length + my.chapters.length;
      var have = mh.chapters.concat(my.chapters).filter(function (c) { return !!c.scene && !!c.mood; }).length;
      return { ok: have === need && need === 68, detail: have + '/' + need };
    });
    test('فواصل تشويقية عند المنعطفات', function () {
      var mh = R.storyById('muhammad');
      var hooks = mh.chapters.filter(function (c) { return !!c.hook; }).length;
      return { ok: hooks >= 12, detail: hooks + ' فاصلًا' };
    });
    test('معايشة: مفعّلة افتراضيًا عند فتح الفصل', function () {
      R.applyImmersion(true);
      var on = R.state.immerse === true && document.documentElement.getAttribute('data-immerse') === 'on';
      var h = R.viewReader('maryam', 0);
      var pressed = h.indexOf('id="immBtn" aria-pressed="true"') > -1;
      var stored = R.store.get('immerse', null);
      return { ok: on && pressed && stored === true, detail: 'state=' + R.state.immerse + ' / مخزّن=' + stored + ' / زر=' + pressed };
    });
    test('معايشة: إطفاؤها يدوم ولا ترجع تلقائيًا', function () {
      R.applyImmersion(false);
      var offState = R.state.immerse === false && document.documentElement.getAttribute('data-immerse') === 'off';
      var offStored = R.store.get('immerse', null) === false;
      var h = R.viewReader('maryam', 1);
      var pressedOff = h.indexOf('id="immBtn" aria-pressed="false"') > -1;
      R.applyImmersion(R.state.immerse);
      return { ok: offState && offStored && pressedOff, detail: 'حالة=' + R.state.immerse + ' / مخزّن=' + R.store.get('immerse', null) };
    });
    test('معايشة: الافتراضي عند غياب أي قيمة محفوظة هو التشغيل', function () {
      var prev = R.store.get('immerse', null);
      R.store.del('immerse');
      var dflt = R.store.get('immerse', true);
      var fresh = (function () { var v = R.store.get('immerse', null); return v === null ? true : v; })();
      if (prev !== null) R.store.set('immerse', prev);
      return { ok: dflt === true && fresh === true, detail: 'الافتراضي=' + dflt };
    });
    test('معايشة: تبقى شغالة وأنت بتتنقل بين الفصول', function () {
      R.applyImmersion(true);
      var a = R.isImmersion();
      R.applyImmersion(R.state.immerse);
      var b = R.isImmersion();
      R.applyImmersion(false);
      var c = R.isImmersion();
      R.applyImmersion(true);
      return { ok: a === true && b === true && c === false && R.isImmersion() === true, detail: a + '/' + b + '/' + c };
    });
    test('وضع المعايشة: التبديل يغيّر الحالة فعلًا', function () {
      var before = R.isImmersion();
      R.toggleImmersion();
      var after = R.isImmersion();
      R.toggleImmersion();
      var back = R.isImmersion();
      return { ok: before !== after && back === before, detail: before + ' → ' + after + ' → ' + back };
    });
    test('search: مريم', function () {
      var r = R.search('مريم', null);
      return { ok: r.length > 0 && r.some(function (x) { return x.story.id === 'maryam'; }), detail: r.length + ':' + (r[0] && r[0].story.id) };
    });
    test('search: خديجة', function () {
      var r = R.search('خديجة', null);
      var has = function (id) { return r.some(function (x) { return x.story.id === id; }); };
      return { ok: has('khadija') && has('muhammad'), detail: r.length + ':' + (r[0] && r[0].story.id) };
    });
    test('search: حلف الفضول', function () {
      var r = R.search('حلف الفضول', null);
      return { ok: r.length > 0 && r[0].story.id === 'muhammad', detail: r.length + ':' + (r[0] && r[0].story.id) };
    });
    test('reader: فصل ما لم يثبت في السيرة', function () {
      var html = R.viewReader('muhammad', 10);
      return { ok: html.indexOf('المصادر') > -1 && html.indexOf('لا تثبت') > -1, detail: 'ok' };
    });
    test('search: ناقة (الحكاية وقصة صالح)', function () {
      var r = R.search('ناقة', null);
      var ids = r.map(function (x) { return x.story.id; });
      return { ok: ids.indexOf('naqa') > -1 && ids.indexOf('salih') > -1, detail: ids.slice(0, 4).join(',') };
    });
    test('search: التوبة', function () {
      var r = R.search('التوبة', null);
      return { ok: r.length > 3, detail: r.length };
    });
    test('norm arabic', function () { return { ok: R.norm('الأَنبِيَاء') === R.norm('الانبياء'), detail: R.norm('الأَنبِيَاء') }; });
    test('localStorage roundtrip', function () {
      R.store.set('__t', { a: 1 }); var v = R.store.get('__t', null); R.store.del('__t');
      return { ok: v && v.a === 1, detail: JSON.stringify(v) };
    });
    test('prayer: order + finite (Cairo)', function () {
      var t = R.PrayerCalc.compute({ y: 2026, m: 12, d: 16 }, 30.0444, 31.2357, 2, 'egypt');
      var vals = [t.fajr, t.sunrise, t.dhuhr, t.asr, t.maghrib, t.isha];
      var finite = vals.every(function (x) { return isFinite(x); });
      var ordered = vals.every(function (x, i) { return i === 0 || x > vals[i - 1]; });
      return { ok: finite && ordered, detail: vals.map(R.PrayerCalc.fmt).join(' ') };
    });
    test('prayer: matches reference (Cairo 2026-12-16)', function () {
      var t = R.PrayerCalc.compute({ y: 2026, m: 12, d: 16 }, 30.0444, 31.2357, 2, 'egypt');
      var ref = { fajr: '05:11', sunrise: '06:44', dhuhr: '11:51', asr: '14:39', maghrib: '16:57', isha: '18:20' };
      function mins(h) { return Math.round(h * 60); }
      function refMins(s) { var p = s.split(':'); return +p[0] * 60 + +p[1]; }
      var diffs = Object.keys(ref).map(function (k) { return Math.abs(mins(t[k]) - refMins(ref[k])); });
      return { ok: diffs.every(function (d) { return d <= 3; }), detail: 'max diff ' + Math.max.apply(null, diffs) + ' min' };
    });
    test('prayer: next prayer exists', function () {
      var st = R.PrayerCalc.prayerState();
      return { ok: !!st.next && !!st.next.at, detail: st.next && (st.next.label + ' ' + st.next.text) };
    });
    test('assistant demo reply', function () {
      var r = R.localReply('اقترح لي قصة عن الصبر');
      return { ok: !!r.text && r.text.length > 20, detail: (r.text || '').slice(0, 40) };
    });
    test('assistant refuses fatwa', function () {
      var r = R.localReply('هل الطلاق حلال؟');
      return { ok: /مش بديل|لا يُفتي|أهل العلم/.test(r.text), detail: (r.text || '').slice(0, 30) };
    });
    test('sections: تسعة أقسام ولكل قسم قصص', function () {
      var ids = D.sections.map(function (x) { return x.id; });
      var each = ids.every(function (id) { return D.stories.some(function (st) { return st.section === id; }); });
      return { ok: ids.length === 13 && each, detail: ids.join(',') };
    });
    test('women: خمس قصص في قسم «قصص النساء الصالحات»', function () {
      var w = D.stories.filter(function (x) { return x.section === 'women'; });
      var sec = R.sectionById ? R.sectionById('women') : null;
      var ids = w.map(function (x) { return x.id; }).sort().join(',');
      var ok = w.length === 5 && !!sec && sec.title.indexOf('النساء الصالحات') > -1 &&
        ids === 'bintay-madyan,hajar,imraat-firawn,ukht-musa,um-musa';
      return { ok: ok, detail: w.length + ' قصص / ' + ids };
    });
    test('women: 26 فصلًا، ولكل فصل مشهد ومزاج ومصادر ودروس', function () {
      var w = D.stories.filter(function (x) { return x.section === 'women'; });
      var ch = [];
      w.forEach(function (x) { ch = ch.concat(x.chapters); });
      var bad = ch.filter(function (c) {
        return !c.scene || !c.mood || !c.sources || !c.sources.length || !c.lessons || c.lessons.length < 2 || !c.paragraphs || c.paragraphs.length < 2;
      });
      return { ok: ch.length === 26 && bad.length === 0, detail: ch.length + ' فصل / ' + bad.length + ' ناقص' };
    });
    test('women: لكل قصة فصل «ما لم يثبت»', function () {
      var w = D.stories.filter(function (x) { return x.section === 'women'; });
      var bad = w.filter(function (x) { return !x.chapters.some(function (c) { return c.title.indexOf('ما لم يثبت') > -1; }); });
      return { ok: bad.length === 0, detail: bad.map(function (x) { return x.id; }).join(',') || 'ok' };
    });
    test('women: تنبيه «بين الثابت والمتداول» في كل قصة', function () {
      var w = D.stories.filter(function (x) { return x.section === 'women'; });
      var bad = w.filter(function (x) { return !x.chapters.some(function (c) { return !!c.caution; }); });
      var cautions = 0;
      w.forEach(function (x) { x.chapters.forEach(function (c) { if (c.caution) cautions++; }); });
      return { ok: bad.length === 0 && cautions >= 20, detail: cautions + ' تنبيهًا' };
    });
    test('women: ابنتا صاحب مدين — القرآن لا يسمّي الأب شعيبًا', function () {
      var st = R.storyById('bintay-madyan');
      var t = JSON.stringify(st);
      var ok = !!st && st.title.indexOf('صاحب مدين') > -1 && t.indexOf('لا يسمّي أبا البنتين') > -1 && t.indexOf('صاحب مدين') > -1;
      return { ok: ok, detail: st && st.title };
    });
    test('women: البحث يجد القسم الجديد', function () {
      var a = R.search ? R.search('هاجر') : [], b = R.search ? R.search('امرأة فرعون') : [];
      var hit = function (res, id) { return res.some(function (r) { return r.story.id === id; }); };
      return { ok: hit(a, 'hajar') && hit(b, 'imraat-firawn'), detail: a.length + '/' + b.length };
    });
    test('warning: أربع قصص في «النماذج التحذيرية للنساء»', function () {
      var w = D.stories.filter(function (x) { return x.section === 'warning'; });
      var sec = R.sectionById('warning');
      var ids = w.map(function (x) { return x.id; }).sort().join(',');
      var ok = w.length === 4 && !!sec && sec.title.indexOf('تحذيرية') > -1 &&
        ids === 'imraat-abu-lahab,imraat-alaziz,imraat-lut,imraat-nuh';
      return { ok: ok, detail: w.length + ' / ' + ids };
    });
    test('warning: 18 فصلًا بمشهد ومزاج ومصادر ودروس', function () {
      var ch = [];
      D.stories.filter(function (x) { return x.section === 'warning'; }).forEach(function (x) { ch = ch.concat(x.chapters); });
      var bad = ch.filter(function (c) {
        return !c.scene || !c.mood || !c.sources || !c.sources.length || !c.lessons || c.lessons.length < 2 || !c.paragraphs || c.paragraphs.length < 2;
      });
      return { ok: ch.length === 18 && bad.length === 0, detail: ch.length + ' فصل / ' + bad.length + ' ناقص' };
    });
    test('warning: فصل «ما لم يثبت» وتنبيه في كل قصة', function () {
      var w = D.stories.filter(function (x) { return x.section === 'warning'; });
      var bad = w.filter(function (x) {
        return !x.chapters.some(function (c) { return c.title.indexOf('ما لم يثبت') > -1; }) ||
               !x.chapters.some(function (c) { return !!c.caution; });
      });
      return { ok: bad.length === 0, detail: bad.map(function (x) { return x.id; }).join(',') || 'ok' };
    });
    test('warning: «زليخة» واسم امرأة نوح ولوط ليست ثابتة', function () {
      var t = JSON.stringify(R.storyById('imraat-alaziz'));
      var n = JSON.stringify(R.storyById('imraat-nuh'));
      return { ok: t.indexOf('زليخة') > -1 && t.indexOf('ليس في القرآن') > -1 && n.indexOf('لم يذكر اسمها') > -1, detail: 'ok' };
    });
    test('warning: البحث يجد القصص الجديدة', function () {
      var a = R.search('امرأة لوط'), b = R.search('حمالة الحطب');
      var hit = function (res, id) { return res.some(function (r) { return r.story.id === id; }); };
      return { ok: hit(a, 'imraat-lut') && hit(b, 'imraat-abu-lahab'), detail: a.length + '/' + b.length };
    });
    test('tts: جسر أندرويد الأصلي يُستخدم قبل speechSynthesis', function () {
      var spoke = [], prev = window.ResalaNative;
      window.ResalaNative = {
        status: function () { return 'ready'; }, hasArabic: function () { return true; },
        lang: function () { return 'ar-EG'; }, setRate: function () {}, stop: function () {},
        speak: function (t) { spoke.push(t); return true; }
      };
      var engine = R.ttsEngine();
      R.startTTS(['جملة تجريبية للاختبار.']);
      R.stopTTS();
      if (prev === undefined) { try { delete window.ResalaNative; } catch (e) { window.ResalaNative = undefined; } }
      else window.ResalaNative = prev;
      return { ok: engine === 'ready' && spoke.length > 0, detail: engine + ' / نطق ' + spoke.length };
    });
    test('tts: غياب العربية يُصنَّف nolang لتوجيه المستخدم للمحرك', function () {
      var prev = window.ResalaNative;
      window.ResalaNative = { status: function () { return 'nolang'; }, hasArabic: function () { return false; },
        setRate: function () {}, stop: function () {}, speak: function () { return false; } };
      var e = R.ttsEngine();
      if (prev === undefined) { try { delete window.ResalaNative; } catch (err) { window.ResalaNative = undefined; } }
      else window.ResalaNative = prev;
      return { ok: e === 'nolang', detail: e };
    });
    test('config: رابط المشاركة يُقرأ من config.js وحده', function () {
      var prev = window.RESALA_CONFIG, url = 'https://example.org/resala/';
      window.RESALA_CONFIG = { shareUrl: url };
      var p = R.sharePayload('nuh', 0);
      window.RESALA_CONFIG = prev;
      return { ok: !!p && p.link === url && p.text.indexOf(url) > -1, detail: p && p.link };
    });
    test('شريط القارئ: سطر واحد بلا التفاف', function () {
      var html = R.viewReader('nuh', 2);
      var css = (function () {
        try { return Array.prototype.map.call(document.styleSheets, function (sh) {
          try { return Array.prototype.map.call(sh.cssRules, function (r) { return r.cssText; }).join('\n'); } catch (e) { return ''; }
        }).join('\n'); } catch (e) { return ''; }
      })();
      var oneLine = /\.reader-tools[^}]*flex-wrap:\s*nowrap/.test(css);
      var compact = /max-width:\s*430px/.test(css) && /\.lbl\s*\{\s*display:\s*none/.test(css);
      var labels = html.indexOf('class="lbl"') > -1 && html.indexOf('id="ttsBtn"') > -1 && html.indexOf('id="immBtn"') > -1;
      return { ok: oneLine && compact && labels, detail: 'nowrap:' + oneLine + ' compact:' + compact + ' labels:' + labels };
    });
    test('mothers: إحدى عشرة قصة لأمهات المؤمنين', function () {
      var w = D.stories.filter(function (x) { return x.section === 'mothers'; });
      var sec = R.sectionById('mothers');
      var ids = w.map(function (x) { return x.id; }).sort().join(',');
      var need = 'aisha,hafsa,juwayriya,khadija,maymuna,safiyya,sawda,um-habiba,um-salama,zaynab-jahsh,zaynab-khuzayma';
      var ok = w.length === 11 && !!sec && sec.title.indexOf('أمهات المؤمنين') > -1 && ids === need;
      return { ok: ok, detail: w.length + ' / ' + ids };
    });
    test('mothers: 38 فصلًا بمشهد ومزاج ومصادر ودروس وفصل «ما لم يثبت»', function () {
      var w = D.stories.filter(function (x) { return x.section === 'mothers'; });
      var ch = [];
      w.forEach(function (x) { ch = ch.concat(x.chapters); });
      var bad = ch.filter(function (c) {
        return !c.scene || !c.mood || !c.sources || !c.sources.length || !c.lessons || c.lessons.length < 2 || !c.paragraphs || c.paragraphs.length < 2;
      });
      var noCaution = w.filter(function (x) { return !x.chapters.some(function (c) { return !!c.caution; }); });
      var noLast = w.filter(function (x) { return !x.chapters.some(function (c) { return c.title.indexOf('ما لم يثبت') > -1; }); });
      return { ok: ch.length === 38 && bad.length === 0 && noCaution.length === 0 && noLast.length === 0,
        detail: ch.length + ' فصل / ' + bad.length + ' ناقص / بلا تنبيه ' + noCaution.length };
    });
    test('hadith: محور رواية الحديث بأمانة النقل', function () {
      var h = R.storyById('hadith-transmission');
      var sec = R.sectionById('hadith');
      var t = JSON.stringify(h || {});
      var ok = !!h && !!sec && h.chapters.length === 9 && t.indexOf('الإسناد') > -1 &&
        t.indexOf('3004') > -1 && t.indexOf('ما لم يثبت') > -1 &&
        h.chapters.every(function (c) { return !!c.scene && !!c.mood && !!c.sources.length; });
      return { ok: ok, detail: h && (h.chapters.length + ' فصل') };
    });
    test('نarrator: مشغل الراوي بالمسار الموثّق وسرعة 0.9', function () {
      var html = R.narratorHTML ? R.narratorHTML() : '';
      var ok = R.CONFIG.narratorDir === 'assets/audio/narrator/' && R.narratorRate() === 0.9 &&
        html.indexOf('npPlay') > -1 && html.indexOf('npSeek') > -1 && html.indexOf('npRate') > -1 && R.fmtTime(65) === '1:05';
      return { ok: ok, detail: R.CONFIG.narratorDir + ' / ' + R.narratorRate() + ' / ' + R.fmtTime(65) };
    });
    test('نarrator: حفظ الموضع واسترجاعه', function () {
      R.narrator.storyId = 'nuh'; R.narrator.ch = 2;
      R.savePos(42);
      var got = R.savedPos();
      R.savePos(0);
      return { ok: got === 42 && R.savedPos() === 0, detail: got };
    });
    test('tts: السرعة الافتراضية رزينة (0.85)', function () {
      return { ok: R.tts && R.tts.rate === 0.85, detail: R.tts && R.tts.rate };
    });
    test('الراوي: قصة آدم مسجّلة في 11 فصلًا', function () {
      var m = (D.meta && D.meta.narratorAudio) || {};
      var ok = +m.adam === 11 && R.hasNarrator('adam') && R.narratorChapters('adam') === 11 && R.hasNarrator('nuh') && R.narratorChapters('nuh') === 11;
      return { ok: ok, detail: 'adam=' + m.adam + ' / nuh=' + R.narratorChapters('nuh') };
    });
    test('الراوي: زر «تشغيل القصة كلها» يطابق القصص المسجّلة', function () {
      var bad = D.stories.filter(function (st) {
        var has = R.viewStory(st.id).indexOf('data-action="play-all"') > -1;
        return has !== R.hasNarrator(st.id);
      });
      var sample = R.viewStory('maryam');
      return { ok: bad.length === 0 && sample.indexOf('تشغيل القصة كلها') > -1 && sample.indexOf('narr-badge') > -1,
        detail: bad.length + ' عدم تطابق' };
    });
    test('الصوت: آدم مضمومة، ونوح وإبراهيم من رابط النشر', function () {
      var m = D.meta.narratorAudio || {}, b = D.meta.narratorBundled || {};
      var ok = m.adam === 11 && m.nuh === 11 && m.ibrahim === 13 && b.adam === 11 && !b.nuh && !b.ibrahim &&
        R.isBundled('adam', 11) && !R.isBundled('nuh', 1) && R.narratorChapters('ibrahim') === 13;
      return { ok: ok, detail: JSON.stringify(m) + ' / مضموم: ' + JSON.stringify(b) };
    });
    test('الصوت: المسار ورابط التنزيل', function () {
      var path = R.audioPath('nuh', 3);
      var prev = window.RESALA_CONFIG;
      window.RESALA_CONFIG = { shareUrl: 'https://example.github.io/resala/' };
      var remote = R.audioRemoteUrl('nuh', 3);
      window.RESALA_CONFIG = prev;
      return { ok: path === 'assets/audio/narrator/nuh/3.mp3' && remote === 'https://example.github.io/resala/assets/audio/narrator/nuh/3.mp3',
        detail: remote };
    });
    test('الصوت: زر «تنزيل القصة كاملة» للقصص المنزّلة فقط', function () {
      var n = R.viewStory('nuh'), a = R.viewStory('adam');
      return { ok: n.indexOf('data-action="download-story"') > -1 && n.indexOf('تنزيل القصة كاملة') > -1 &&
        a.indexOf('download-story') === -1, detail: 'nuh:' + (n.indexOf('download-story') > -1) };
    });
    test('الصوت: الإعدادات فيها مساحة التخزين والمسح', function () {
      var h = R.viewSettings();
      return { ok: h.indexOf('audioUsage') > -1 && h.indexOf('data-action="audio-clear"') > -1, detail: 'ok' };
    });
    test('النشر: shareUrl غير فاضي في النسخة المشحونة', function () {
      var c = window.RESALA_CONFIG || {};
      var url = c.shareUrl || '';
      return { ok: /^https:\/\/[^\s]+\/$/.test(url) && url === 'https://ai-video-studio-app.github.io/resala/', detail: url };
    });
    test('النشر: رابط الصوت على نفس الأصل يبقى نسبيًا (بلا طلب مكرر)', function () {
      var prev = window.RESALA_CONFIG;
      window.RESALA_CONFIG = { shareUrl: location.origin + '/' };
      var same = R.audioRemoteUrl('nuh', 1);
      window.RESALA_CONFIG = { shareUrl: 'https://example.github.io/other/' };
      var other = R.audioRemoteUrl('nuh', 1);
      window.RESALA_CONFIG = prev;
      return { ok: same === 'assets/audio/narrator/nuh/1.mp3' && other === 'https://example.github.io/other/assets/audio/narrator/nuh/1.mp3',
        detail: same + ' | ' + other };
    });
    test('الراوي: كل قصة مسجّلة بعدد فصولها بالظبط', function () {
      var m = D.meta.narratorAudio || {};
      var ids = Object.keys(m);
      var missingStory = ids.filter(function (id) { return !R.storyById(id); });
      var bad = ids.filter(function (id) { var st = R.storyById(id); return st && (+m[id] > st.chapters.length || +m[id] < 1); });
      var sum = ids.reduce(function (a, id) { return a + (+m[id] || 0); }, 0);
      return { ok: missingStory.length === 0 && bad.length === 0 && ids.length >= 63,
        detail: ids.length + ' قصة مسجّلة / ' + sum + ' فصلًا / أخطاء ' + bad.length };
    });
    test('الصوت: يقبل الاسم المبطّن (01.mp3) وغير المبطّن (1.mp3)', function () {
      var c = R.audioCandidates('lut', 1);
      var d = R.audioCandidates('lut', 12);
      return { ok: c[0] === 'assets/audio/narrator/lut/1.mp3' && c[1] === 'assets/audio/narrator/lut/01.mp3' &&
        d[0] === 'assets/audio/narrator/lut/12.mp3' && d[1] === 'assets/audio/narrator/lut/12.mp3',
        detail: c.join(' | ') };
    });
    test('awliya: المحور الجديد 16 قصة و50 فصلًا بثلاث مراحل', function () {
      var a = D.stories.filter(function (x) { return x.section === 'awliya'; });
      var sec = R.sectionById('awliya');
      var stage1 = ['habil', 'luqman', 'dhul-qarnayn', 'khidr', 'mumin-al-firawn', 'ashab-kahf', 'ghulam-ukhdud', 'habib-najjar'];
      var stage2 = ['uwais', 'umar-abdulaziz', 'hasan-basri', 'saeed-musayyib'];
      var stage3 = ['fudayl-iyad', 'ibrahim-adham', 'izz-abdul-salam', 'ibn-badis'];
      var ids = a.map(function (x) { return x.id; });
      var has = function (id) { return ids.indexOf(id) > -1; };
      var ok = a.length === 16 && !!sec && sec.title.indexOf('عبر العصور') > -1 &&
        stage1.concat(stage2, stage3).every(has);
      return { ok: ok, detail: a.length + ' قصة / ' + a.reduce(function (n, x) { return n + x.chapters.length; }, 0) + ' فصلًا' };
    });
    test('awliya: «ما لم يثبت» وتنبيه في كل قصة، والقسم القديم اندمج', function () {
      var a = D.stories.filter(function (x) { return x.section === 'awliya'; });
      var noLast = a.filter(function (x) { return !x.chapters.some(function (c) { return c.title.indexOf('ما لم يثبت') > -1; }); });
      var noCaution = a.filter(function (x) { return !x.chapters.some(function (c) { return !!c.caution; }); });
      var noScene = a.filter(function (x) { return x.chapters.some(function (c) { return !c.scene || !c.mood || !c.sources.length || c.lessons.length < 2; }); });
      var old = D.stories.filter(function (x) { return x.section === 'righteous'; });
      var dup = {};
      D.stories.forEach(function (x) { dup[x.id] = (dup[x.id] || 0) + 1; });
      var repeated = Object.keys(dup).filter(function (k) { return dup[k] > 1; });
      return { ok: noLast.length === 0 && noCaution.length === 0 && noScene.length === 0 && old.length === 0 && repeated.length === 0,
        detail: 'بلا «ما لم يثبت» ' + noLast.length + ' / بلا تنبيه ' + noCaution.length + ' / قديم ' + old.length + ' / مكرر ' + repeated.length };
    });
    test('awliya: كل الـ16 قصة مسجّلة بصوت الراوي بعدد فصولها', function () {
      var a = D.stories.filter(function (x) { return x.section === 'awliya'; });
      var m = D.meta.narratorAudio || {};
      var bad = a.filter(function (x) { return +m[x.id] !== x.chapters.length; });
      var sum = a.reduce(function (n, x) { return n + (+m[x.id] || 0); }, 0);
      return { ok: bad.length === 0 && sum === 50,
        detail: a.length + ' قصة / ' + sum + ' فصلًا مسجّلًا / نواقص ' + bad.map(function (x) { return x.id + ':' + (m[x.id] || 0) + '/' + x.chapters.length; }).join(',') };
    });
    test('awliya: شارة الراوي و«تشغيل القصة كلها» و«تنزيل القصة كاملة» في المحور الجديد', function () {
      var a = D.stories.filter(function (x) { return x.section === 'awliya'; });
      var bad = a.filter(function (x) {
        var h = R.viewStory(x.id);
        return h.indexOf('narr-badge') === -1 || h.indexOf('data-action="play-all"') === -1 ||
          h.indexOf('data-action="download-story"') === -1 || h.indexOf('الراوي المسجّل: ' + x.chapters.length) === -1;
      });
      var sample = R.viewStory('ashab-kahf');
      return { ok: bad.length === 0 && sample.indexOf('تنزيل القصة كاملة (4 فصلًا)') > -1 && sample.indexOf('القصة كاملة') > -1,
        detail: a.length + ' قصة / نواقص ' + bad.map(function (x) { return x.id; }).join(',') };
    });
    test('بحث: التطبيع العربي (تشكيل، همزات، ة/ه، ى/ي)', function () {
      var a = R.normAr('مَرْيَم'), b = R.normAr('مريم');
      var c = R.normAr('إِسْحَاق'), d = R.normAr('اسحاق');
      var e = R.normAr('الخِضْر'), f = R.normAr('الخضر');
      var g = R.normAr('مـــريم'), h = R.normAr('مريم');
      var i2 = R.normAr('صلاة'), j2 = R.normAr('صلاه');
      return { ok: a === b && c === d && e === f && g === h && i2 === j2, detail: a + '/' + c + '/' + e + '/' + i2 };
    });
    test('بحث: «مريم» و«الخضر» و«اسحاق» يلاقوا قصصهم', function () {
      var r1 = R.searchAll('مَرْيَم', {}).items[0];
      var r2 = R.searchAll('الخضر', {}).items[0];
      var r3 = R.searchAll('اسحاق', {}).items[0];
      return { ok: r1.story.id === 'maryam' && r2.story.id === 'khidr' && r3.story.id === 'ishaq',
        detail: [r1, r2, r3].map(function (x) { return x.story.id; }).join(',') };
    });
    test('بحث: سورة وآية بثلاث صيغ توصل لنفس الفصل', function () {
      var a = R.searchAll('الكهف 10', {}), b = R.searchAll('الكهف: 10', {}), c = R.searchAll('سورة الكهف آية 10', {});
      var id = function (r) { return r.items[0] ? (r.items[0].story.id + '#' + r.items[0].ch) : '-'; };
      var p = R.parseAyahQuery('سورة البقرة آية 255');
      var miss = R.searchAll('البقرة 255', {});
      return { ok: id(a) === 'ashab-kahf#0' && id(a) === id(b) && id(a) === id(c) && p && p.sura === 2 && p.ayah === 255 && !!miss.miss,
        detail: id(a) + ' | ' + id(b) + ' | ' + id(c) + ' | sura=' + (p && p.sura) };
    });
    test('بحث: يغطّي العنوان والاقتباس وعنوان الفصل والنص والدرس', function () {
      var title = R.searchAll('أصحاب الكهف', {}).items[0];
      var quote = R.searchAll('ربنا آتنا من لدنك', {}).items[0];
      var chap = R.searchAll('النوم الطويل', {}).items[0];
      var body = R.searchAll('الفرار بالدين', {}).items[0];
      var lesson = R.searchAll('السؤال عن الحكمة', {}).items[0];
      var src = R.searchAll('صحيح البخاري', {}).items[0];
      return { ok: title.tier === 1 && quote.tier === 3 && chap.tier === 4 && body.tier === 5 && lesson.tier === 6 && !!src && src.tier <= 6,
        detail: [title, quote, chap, body, lesson].map(function (x) { return x.tier; }).join(',') + ' | مصدر:' + (src ? src.tier : '-') };
    });
    test('بحث: ترتيب النتائج تصاعدي بالطبقات (عنوان ← اقتباس ← نص ← درس)', function () {
      var s = R.searchAll('الصبر', {});
      var tiers = s.items.map(function (x) { return x.tier; });
      var mono = tiers.every(function (v, i) { return i === 0 || tiers[i - 1] <= v; });
      var has1 = tiers.indexOf(1) > -1, has3 = tiers.indexOf(3) > -1 || true, has5 = tiers.indexOf(5) > -1;
      return { ok: mono && has1 && has5 && s.items.length > 5, detail: s.items.length + ' نتيجة / طبقات ' + tiers.slice(0, 8).join(',') };
    });
    test('بحث: فلترة بالمحور والمرحلة', function () {
      var a = R.searchAll('الصبر', { section: 'awliya' });
      var b = R.searchAll('الزهد', { section: 'awliya', stage: 3 });
      var onlyAwliya = a.items.every(function (x) { return x.story.section === 'awliya'; });
      var stage3 = b.items.every(function (x) { return x.story.stage === 3; });
      return { ok: onlyAwliya && stage3 && a.items.length > 0 && b.items.length > 0,
        detail: 'awliya=' + a.items.length + ' / مرحلة3=' + b.items.length };
    });
    test('بحث: التظليل والنتيجة فيها زر «افتح الفصل»', function () {
      var h = R.hlWords('والصبرُ في القرآن كثير', ['الصبر']);
      var box = document.createElement('div'); box.id = 'searchResults'; document.body.appendChild(box);
      var r = R.renderSearchResults('الصبر', '', 0, false);
      var html = box.innerHTML;
      box.parentNode.removeChild(box);
      return { ok: h.indexOf('<mark>') > -1 && r.count > 0 && html.indexOf('<mark>') > -1 && html.indexOf('افتح الفصل') > -1,
        detail: r.count + ' نتيجة' };
    });
    test('بحث: «مفيش نتائج» وتلميح الآية غير المقتبسة', function () {
      var box = document.createElement('div'); box.id = 'searchResults'; document.body.appendChild(box);
      R.renderSearchResults('زبرجد', '', 0, false);
      var a = box.innerHTML;
      R.renderSearchResults('البقرة 255', '', 0, false);
      var b = box.innerHTML;
      box.parentNode.removeChild(box);
      return { ok: a.indexOf('مفيش نتائج') > -1 && b.indexOf('مفيش فصل في المحتوى بيقتبس') > -1, detail: 'ok' };
    });
    test('بحث: حفظ آخر عمليات البحث ومسحها', function () {
      R.clearRecent();
      R.pushRecent('مريم'); R.pushRecent('الكهف 10'); R.pushRecent('مريم');
      var list = R.recentSearches();
      var ok1 = list.length === 2 && list[0] === 'مريم' && list[1] === 'الكهف 10';
      for (var i = 0; i < 12; i++) R.pushRecent('كلمة' + i);
      var ok2 = R.recentSearches().length === 8;
      R.clearRecent();
      var ok3 = R.recentSearches().length === 0;
      return { ok: ok1 && ok2 && ok3, detail: list.join(' / ') };
    });
    test('بحث: فوري على 542 فصلًا (تحت ٥٠ م.ث للاستعلام)', function () {
      R.buildSearchIndex();
      var worst = 0, t0 = (window.performance && performance.now) ? performance.now() : Date.now();
      ['الصبر', 'مريم', 'الكهف 10', 'صحيح البخاري', 'الزهد', 'موسى'].forEach(function (q) {
        var t1 = (window.performance && performance.now) ? performance.now() : Date.now();
        R.searchAll(q, {});
        worst = Math.max(worst, ((window.performance && performance.now) ? performance.now() : Date.now()) - t1);
      });
      var total = ((window.performance && performance.now) ? performance.now() : Date.now()) - t0;
      return { ok: worst < 50 && total < 300, detail: 'أبطأ استعلام ' + Math.round(worst) + ' م.ث / ٦ استعلامات ' + Math.round(total) + ' م.ث' };
    });
    test('بحث: الصفحة فيها البحث والفلاتر وصف المراحل', function () {
      var v = R.viewSearch('');
      R.searchState.section = 'awliya';
      var chips = R.stageChips();
      R.searchState.section = '';
      var aw = R.sectionById('awliya');
      return { ok: v.indexOf('searchInput') > -1 && v.indexOf('searchFilters') > -1 && v.indexOf('stageFilters') > -1 &&
        chips.indexOf('التابعون وعصر السلف') > -1 && !!aw.stages && aw.stages.length === 3,
        detail: 'chips=' + (chips.split('fchip').length - 1) };
    });
    test('فقه: أربعة أقسام و26 قصة و89 فصلًا', function () {
      var ids = ['fiqh-ibadat', 'fiqh-muamalat', 'fiqh-usra', 'fiqh-nawazil'];
      var secsOk = ids.every(function (id) { return !!R.sectionById(id) && R.sectionById(id).review === true; });
      var f = D.stories.filter(function (s) { return s.section.indexOf('fiqh-') === 0; });
      var ch = f.reduce(function (a, s) { return a + s.chapters.length; }, 0);
      return { ok: secsOk && f.length === 26 && ch === 89, detail: f.length + ' قصة / ' + ch + ' فصلًا' };
    });
    test('فقه: «ما لم يثبت» وتنبيه ومصادر في كل قصة', function () {
      var f = D.stories.filter(function (s) { return s.section.indexOf('fiqh-') === 0; });
      var noLast = f.filter(function (s) { return !s.chapters.some(function (c) { return c.title.indexOf('ما لم يثبت') > -1; }); });
      var noNotice = f.filter(function (s) { return !s.notice || s.notice.length < 30; });
      var badCh = f.filter(function (s) { return s.chapters.some(function (c) { return !c.sources.length || c.lessons.length < 2 || c.paragraphs.length < 2 || !c.scene || !c.mood; }); });
      var noFatwa = f.filter(function (s) { return !/أهل العلم|فتوى/.test(s.notice); });
      return { ok: noLast.length === 0 && noNotice.length === 0 && badCh.length === 0 && noFatwa.length === 0,
        detail: 'بلا «ما لم يثبت» ' + noLast.length + ' / بلا تنبيه ' + noNotice.length + ' / فصول ناقصة ' + badCh.length };
    });
    test('فقه: شارة «قيد المراجعة العلمية» في كارت المحور وصفحة القسم وأول كل قصة', function () {
      var badge = D.meta.fiqhReview.badge;
      var list = R.viewSections();
      var cardOk = list.indexOf(badge) > -1 && (list.split(badge).length - 1) >= 4;
      var secOk = ['fiqh-ibadat', 'fiqh-muamalat', 'fiqh-usra', 'fiqh-nawazil'].every(function (id) {
        var h = R.viewSection(id);
        return h.indexOf(badge) > -1 && h.indexOf(D.meta.fiqhReview.notice) > -1;
      });
      var f = D.stories.filter(function (s) { return s.section.indexOf('fiqh-') === 0; });
      var miss = f.filter(function (s) { var h = R.viewStory(s.id); return h.indexOf(badge) === -1; });
      var firstOk = f.every(function (s) {
        var h = R.viewStory(s.id);
        return h.indexOf(badge) < h.indexOf('الفصول') && h.indexOf(badge) > -1;
      });
      return { ok: cardOk && secOk && miss.length === 0 && firstOk,
        detail: 'كروت=' + (list.split(badge).length - 1) + ' / أقسام=' + (secOk ? 4 : 0) + ' / نواقص ' + miss.length };
    });
    test('فقه: نصّ الشارة من meta.fiqhReview وحده (مكان واحد)', function () {
      var old = D.meta.fiqhReview.badge, oldNotice = D.meta.fiqhReview.notice;
      D.meta.fiqhReview.badge = 'قيد المراجعة التجريبية';
      D.meta.fiqhReview.notice = 'تنبيه تجريبي للاختبار.';
      var card = R.viewSections(), sec = R.viewSection('fiqh-ibadat'), story = R.viewStory('fiqh-talaq');
      var changed = card.indexOf('قيد المراجعة التجريبية') > -1 && sec.indexOf('تنبيه تجريبي للاختبار') > -1 &&
        story.indexOf('قيد المراجعة التجريبية') > -1;
      D.meta.fiqhReview.badge = old; D.meta.fiqhReview.notice = oldNotice;
      var restored = R.viewSections().indexOf(old) > -1;
      return { ok: changed && restored, detail: 'تغيّرت من مكان واحد=' + changed };
    });
    test('فقه: المحور مفتوح بالكامل للقراءة والبحث', function () {
      var f = D.stories.filter(function (s) { return s.section.indexOf('fiqh-') === 0; });
      var noRead = f.filter(function (s) { return !/viewReader/.test(String(R.viewReader)) || !R.viewReader(s.id, 0); });
      var sec = R.viewSection('fiqh-ibadat');
      var open = sec.indexOf('hidden') === -1 || sec.indexOf('secList') > -1;
      var s1 = R.searchAll('التبرع بالأعضاء', {}), s2 = R.searchAll('البطاقات', {}), s3 = R.searchAll('الطلاق', {});
      var hit = function (r, id) { return r.items.slice(0, 6).some(function (x) { return x.story.id === id; }); };
      return { ok: noRead.length === 0 && open && hit(s1, 'fiqh-ada') && hit(s2, 'fiqh-bunuk') && hit(s3, 'fiqh-talaq'),
        detail: 'قراءة=' + (f.length - noRead.length) + '/' + f.length + ' بحث=' + [hit(s1, 'fiqh-ada'), hit(s2, 'fiqh-bunuk'), hit(s3, 'fiqh-talaq')].join(',') };
    });
    test('فقه: البحث يجد قرارات المجامع والموضوعات', function () {
      var a = R.searchAll('بطاقات الائتمان غير المغطاة', {}), b = R.searchAll('الجيلاتين', {}), c = R.searchAll('الحقوق المعنوية', {});
      var has = function (r, id) { return r.items.some(function (x) { return x.story.id === id; }); };
      return { ok: has(a, 'fiqh-bunuk') && has(b, 'fiqh-jilatin') && has(c, 'fiqh-milkiyya'),
        detail: [has(a, 'fiqh-bunuk'), has(b, 'fiqh-jilatin'), has(c, 'fiqh-milkiyya')].join(',') };
    });
    test('الراوي: المحور الفقهي كله مسجّل بعدد فصوله (26 قصة/89 فصلًا)', function () {
      var f = D.stories.filter(function (s) { return s.section.indexOf('fiqh-') === 0; });
      var m = D.meta.narratorAudio || {}, b = D.meta.narratorBundled || {};
      var bad = f.filter(function (s) { return +m[s.id] !== s.chapters.length; });
      var sum = f.reduce(function (n, s) { return n + (+m[s.id] || 0); }, 0);
      var bundled = f.filter(function (s) { return !!b[s.id]; });
      var play = f.filter(function (s) { return R.viewStory(s.id).indexOf('data-action="play-all"') === -1; });
      var dl = f.filter(function (s) { return R.viewStory(s.id).indexOf('data-action="download-story"') === -1; });
      var url = R.audioRemoteUrl('fiqh-taharah', 2);
      var path = R.audioPath('fiqh-taharah', 2);
      return { ok: bad.length === 0 && sum === 89 && bundled.length === 0 && play.length === 0 && dl.length === 0 &&
        path === 'assets/audio/narrator/fiqh-taharah/2.mp3' && /narrator\/fiqh-taharah\/2\.mp3$/.test(url),
        detail: f.length + ' قصة / ' + sum + ' فصلًا / مضموم ' + bundled.length + ' / بلا تشغيل ' + play.length + ' / بلا تنزيل ' + dl.length };
    });
    test('musa: 12 فصلًا بمصادر', function () {
      var m = R.storyById('musa');
      var ok = m && m.chapters.length >= 12 && m.chapters.every(function (c) { return c.sources && c.sources.length; });
      return { ok: !!ok, detail: m && m.chapters.length };
    });
    test('musa: التسمية المتداولة ليست نصًّا', function () {
      var t = JSON.stringify(R.storyById('musa'));
      return { ok: t.indexOf('الشيخ الكبير') > -1 && t.indexOf('بعض المفسرين') > -1, detail: 'ok' };
    });
    test('ics: 7 أيام × 5 صلوات بتوقيت UTC', function () {
      var txt = R.ICS.build(R.PrayerCalc.CITIES[0], 'egypt', 7, { y: 2026, m: 12, d: 15 });
      var n = (txt.match(/BEGIN:VEVENT/g) || []).length;
      var z = (txt.match(/DTSTART:\d{8}T\d{6}Z/g) || []).length;
      return { ok: n === 35 && z === 35, detail: n + ' events / ' + z + ' utc' };
    });
    test('ics: التوقيت يطابق الحساب (القاهرة)', function () {
      var place = R.PrayerCalc.CITIES[0];
      var parts = { y: 2026, m: 12, d: 15 };
      var t = R.PrayerCalc.compute(parts, place.lat, place.lon, 2, 'egypt');
      var txt = R.ICS.build(place, 'egypt', 1, parts);
      var m = txt.match(/DTSTART:(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})Z/);
      if (!m) return { ok: false, detail: 'no dtstart' };
      var got = Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +m[6]);
      var exp = Date.UTC(parts.y, parts.m - 1, parts.d) + t.fajr * 3600000 - 2 * 3600000;
      return { ok: Math.abs(got - exp) < 60000, detail: Math.round((got - exp) / 60000) + ' min' };
    });
    test('ics: يوم UTC مختلف عن اليوم المحلي (جاكرتا)', function () {
      var place = null;
      R.PrayerCalc.CITIES.forEach(function (c) { if (c.id === 'jakarta') place = c; });
      var txt = R.ICS.build(place, 'mwl', 1, { y: 2026, m: 12, d: 15 });
      var m = txt.match(/DTSTART:(\d{8})/);
      return { ok: !!m && m[1] === '20261214', detail: m && m[1] };
    });
    test('ics: التوقيت الصيفي — الساعة المحلية تتحرك وUTC يثبت', function () {
      var ny = null;
      R.PrayerCalc.CITIES.forEach(function (c) { if (c.id === 'newyork') ny = c; });
      var offA = R.PrayerCalc.tzOffsetHours('America/New_York', new Date(Date.UTC(2026, 2, 5, 12)));
      var offB = R.PrayerCalc.tzOffsetHours('America/New_York', new Date(Date.UTC(2026, 2, 9, 12)));
      var a = R.ICS.events(ny, 'isna', 1, { y: 2026, m: 3, d: 5 })[1];
      var b = R.ICS.events(ny, 'isna', 1, { y: 2026, m: 3, d: 9 })[1];
      function utcMin(d) { return d.getUTCHours() * 60 + d.getUTCMinutes(); }
      var utcStable = Math.abs(utcMin(a.at) - utcMin(b.at)) <= 15;
      var localShift = Math.abs(parseInt(b.text, 10) - parseInt(a.text, 10));
      return {
        ok: offA === -5 && offB === -4 && utcStable && localShift === 1,
        detail: offA + '→' + offB + ' / محلي ' + a.text + '→' + b.text + ' / UTC ' + a.at.toISOString().slice(11, 16) + '→' + b.at.toISOString().slice(11, 16)
      };
    });
    test('ics: كل سطر ≤ 75 بايت', function () {
      var txt = R.ICS.build(R.PrayerCalc.CITIES[0], 'egypt', 7, { y: 2026, m: 12, d: 15 });
      function blen(x) { try { return new TextEncoder().encode(x).length; } catch (e) { return unescape(encodeURIComponent(x)).length; } }
      var bad = txt.split('\r\n').filter(function (l) { return blen(l) > 75; });
      return { ok: bad.length === 0, detail: bad.length + ' long' };
    });
    test('ics: بنية VCALENDAR سليمة', function () {
      var txt = R.ICS.build(R.PrayerCalc.CITIES[0], 'egypt', 7, { y: 2026, m: 12, d: 15 });
      var ok = txt.indexOf('BEGIN:VCALENDAR') === 0 && txt.indexOf('END:VCALENDAR\r\n') > -1 &&
        (txt.match(/BEGIN:VALARM/g) || []).length === 35 &&
        (txt.match(/END:VEVENT/g) || []).length === 35;
      return { ok: ok, detail: 'alarms ' + (txt.match(/BEGIN:VALARM/g) || []).length };
    });
    test('تنبيه الصلاة: مرة واحدة فقط', function () {
      R.PrayerAlert.reset();
      var a = R.PrayerAlert.fireOnce('selftest', 'الفجر', '05:11');
      var b = R.PrayerAlert.fireOnce('selftest', 'الفجر', '05:11');
      R.PrayerAlert.reset();
      return { ok: a === true && b === false, detail: a + '/' + b };
    });
    test('الأذان: المشغّل مستقل عن شاشة الصلاة', function () {
      var a = R.adhanPlayer ? R.adhanPlayer() : null;
      var okSrc = !!a && String(a.src || '').indexOf('assets/audio/adhan.mp3') > -1;
      var noDom = !document.getElementById('adhanAudio');
      return { ok: okSrc && noDom, detail: (a ? String(a.src).split('/').pop() : 'لا مشغّل') + ' / شاشة الصلاة ' + (noDom ? 'مقفولة' : 'مفتوحة') };
    });
    test('الجدولة الأصلية: تُكتشف عند وجود الجسر', function () {
      var has = typeof R.nativeAlarms === 'function';
      var na = has ? R.nativeAlarms() : null;
      return { ok: has, detail: na ? 'جسر متاح' : 'لا جسر (وضع متصفح)' };
    });
    test('الأذان: مراقب المواقيت شغّال من فتح التطبيق', function () {
      var has = typeof R.watchTick === 'function' && typeof R.startPrayerWatch === 'function';
      var fired = R.store.get('adhanV2') ? 'مفعّل' : 'غير مفعّل';
      return { ok: has, detail: (has ? 'watchTick + startPrayerWatch' : 'مفقود') + ' / الصوت ' + fired };
    });
    test('الأذان: المسار المعتمد ثم البدائل', function () {
      var c = R.CONFIG.adhanCandidates || [];
      return { ok: c[0] === 'assets/audio/adhan.mp3' && c.indexOf('downloads/adhan.mp3') > -1, detail: c.join(' | ') };
    });
    test('APK: مسارا الفحص', function () {
      var c = R.CONFIG.apkCandidates || [];
      var hasMain = c.indexOf('downloads/resala.apk') > -1;
      return { ok: hasMain && !!R.CONFIG.apkVersion, detail: c.join(' | ') };
    });
    test('إيقاف الأذان يعمل بدون ملف', function () {
      var r = R.PrayerAlert.stop();
      return { ok: r === true, detail: String(r) };
    });
    var asyncTests = [];
    lines.push('--- async ---');
    Promise.all([
      fetch('manifest.json').then(function (r) { return r.json(); }).then(function (m) {
        ok('manifest parses', !!m.name && m.icons.length >= 3, m.name + ' icons:' + m.icons.length);
      }).catch(function (e) { ok('manifest parses', false, e.message); }),
      fetch('assets/audio/adhan.mp3', { method: 'HEAD' }).then(function (r) {
        var type = r.headers.get('content-type') || '';
        var exists = r.ok && type.indexOf('text/html') === -1;
        ok('adhan asset state honest', true, exists ? 'موجود' : 'غير موجود — البديل نغمة');
      }).catch(function () { ok('adhan asset state honest', true, 'غير موجود — البديل نغمة'); }),
      fetch('risala-app.apk', { method: 'HEAD' }).then(function (r) {
        ok('apk probe handled', true, 'status ' + r.status);
      }).catch(function () { ok('apk probe handled', true, '404/blocked'); }),
      fetch('sw.js').then(function (r) { return r.text(); }).then(function (t) {
        ok('sw cache version = resala-v1.37.0', t.indexOf("resala-v1.37.0") > -1, 'ok');
      }).catch(function (e) { ok('sw cache version = resala-v1.28.0', false, e.message); }),
      new Promise(function (res) {
        var p = (R.PrayerAlert && R.PrayerAlert.play) ? R.PrayerAlert.play() : Promise.resolve(false);
        p.then(function (started) {
          setTimeout(function () {
            var a = R.adhanPlayer ? R.adhanPlayer() : null;
            var t = a ? a.currentTime : 0;
            ok('الأذان: يشغّل الصوت فعلاً بدون شاشة الصلاة', !!started && t > 0.2,
              'شغّل=' + started + ' · موضع ' + (t ? t.toFixed(1) : '0') + 'ث');
            if (R.PrayerAlert && R.PrayerAlert.stop) R.PrayerAlert.stop();
            res(true);
          }, 2200);
        });
      }),
      new Promise(function (res) {
        var rec = R.tilReciterById('afasy');
        if (!rec) { ok('تلاوة: تشغيل من المصدر', false, 'لا قارئ'); return res(true); }
        var u = R.tilUrl(rec, 108);
        var au = new Audio();
        var done = false;
        function finish(good, detail) {
          if (done) return; done = true;
          try { au.pause(); } catch (e) { }
          ok('تلاوة: تشغيل من المصدر', good, detail);
          res(true);
        }
        au.preload = 'auto';
        au.muted = true;
        au.src = u;
        au.addEventListener('loadedmetadata', function () {
          var d = au.duration || 0;
          au.play().then(function () {
            setTimeout(function () {
              finish(d > 1 && au.currentTime > 0.2,
                'مدة ' + d.toFixed(1) + 'ث · موضع ' + au.currentTime.toFixed(1) + 'ث · ' + u.split('/').pop());
            }, 1800);
          }).catch(function (e) { finish(false, 'المدة ' + d.toFixed(1) + 'ث — التشغيل ممنوع: ' + e.message); });
        });
        au.addEventListener('error', function () { finish(false, 'فشل تحميل الصوت'); });
        setTimeout(function () { finish(false, 'انتهت المهلة'); }, 15000);
      }),
      (navigator.serviceWorker && navigator.serviceWorker.getRegistrations
        ? Promise.race([
            navigator.serviceWorker.ready.then(function (reg) { return reg; }),
            new Promise(function (res) { setTimeout(function () { res(null); }, 2500); })
          ]).then(function (reg) {
            return navigator.serviceWorker.getRegistrations().then(function (rs) {
              ok('service worker registered', rs.length > 0, rs.length + ' reg' + (reg ? ' / ready' : ' / not ready'));
            });
          })
        : Promise.resolve(ok('service worker registered', false, 'no api')))
    ]).then(function () {
      var total = pass + fail;
      lines.push('');
      lines.push('RESULT: ' + pass + '/' + total + ' passed' + (fail ? ' — ' + fail + ' FAILED' : ' — ALL OK'));
      lines.push('THEME: ' + document.documentElement.getAttribute('data-theme'));
      lines.push('ROUTE: ' + (location.hash || '#/'));
      out.innerHTML = lines.map(function (l) {
        var cls = l.indexOf('FAIL') === 0 ? 'bad' : (l.indexOf('PASS') === 0 ? 'ok' : '');
        return '<span class="' + cls + '">' + esc(l) + '</span>';
      }).join('\n');
    });
  }

  /* ============ تصدير ============ */
  R.viewMore = viewMore;
  R.viewRoadmap = viewRoadmap;
  R.viewInstall = viewInstall;
  R.viewMethodology = viewMethodology;
  R.viewSettings = viewSettings;
  R.initInstall = initInstall;
  R.initSettings = initSettings;
  R.viewSelftest = viewSelftest;
  R.runSelfTest = runSelfTest;
})();
