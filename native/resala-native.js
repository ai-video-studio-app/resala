/* =========================================================
   رسالة — جسر الغلاف الأصلي (اختياري)
   هذا الملف لا يفعل شيئًا في المتصفح. داخل نسخة Capacitor
   (APK) يستخدم @capacitor/local-notifications لجدولة إشعارات
   الصلاة على الجهاز، فتصل والتطبيق مغلق.
   راجع native/README.md للخطوات والحدود.
   ========================================================= */
(function () {
  'use strict';
  var C = window.Capacitor;
  if (!C || typeof C.isNativePlatform !== 'function' || !C.isNativePlatform()) return;

  var LN = (C.Plugins && C.Plugins.LocalNotifications) || null;
  if (!LN) {
    window.ResalaNative = { isNative: true, available: false, reason: 'local-notifications plugin not installed' };
    return;
  }

  var CHANNEL = 'resala-prayer';

  function ensureChannel() {
    if (!LN.createChannel) return Promise.resolve();
    return LN.createChannel({
      id: CHANNEL,
      name: 'تنبيهات الصلاة',
      description: 'مواقيت الصلاة في رسالة',
      importance: 4,
      visibility: 1,
      vibration: true,
      sound: 'adhan.wav'
    }).catch(function () { /* القناة موجودة بالفعل */ });
  }

  function permission() {
    return LN.checkPermissions().then(function (p) {
      if (p && p.display === 'granted') return p;
      return LN.requestPermissions();
    });
  }

  function exactState() {
    if (!LN.checkExactNotificationSetting) return Promise.resolve('unknown');
    return LN.checkExactNotificationSetting().then(function (r) {
      return (r && (r.exact_alarm || r.exactAlarm)) || 'unknown';
    }).catch(function () { return 'unknown'; });
  }

  function schedule(events) {
    var list = (events || []).slice(0, 60); // سقف آمن: أسبوع + هامش
    return ensureChannel().then(permission).then(function (p) {
      if (!p || p.display !== 'granted') return { scheduled: 0, reason: 'permission-denied' };
      return exactState().then(function (exact) {
        var notes = list.map(function (ev, i) {
          return {
            id: 1000 + i,
            title: 'حان وقت صلاة ' + ev.label,
            body: ev.place + ' — ' + ev.text,
            schedule: { at: ev.at, allowWhileIdle: true },
            channelId: CHANNEL,
            sound: 'adhan.wav',
            smallIcon: 'ic_stat_resala',
            extra: { key: ev.key, at: ev.at }
          };
        });
        return LN.cancel({ notifications: notes.map(function (n) { return { id: n.id }; }) })
          .catch(function () {})
          .then(function () { return LN.schedule({ notifications: notes }); })
          .then(function () { return { scheduled: notes.length, exact: exact }; });
      });
    });
  }

  function cancelAll() {
    if (!LN.getPending) return Promise.resolve({ cancelled: 0 });
    return LN.getPending().then(function (r) {
      var ids = ((r && r.notifications) || []).map(function (n) { return { id: n.id }; });
      if (!ids.length) return { cancelled: 0 };
      return LN.cancel({ notifications: ids }).then(function () { return { cancelled: ids.length }; });
    });
  }

  window.ResalaNative = {
    isNative: true,
    available: true,
    platform: (C.getPlatform && C.getPlatform()) || 'native',
    request: permission,
    exactState: exactState,
    schedule: schedule,
    cancelAll: cancelAll
  };
})();
