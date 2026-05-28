/* PyroSentry — event log
 * Append-only ring buffer rendered into #eventLog.
 */
(function () {
  const LIST_EL  = () => document.getElementById('eventLog');
  const COUNT_EL = () => document.getElementById('logCount');
  const MAX_ITEMS = 60;

  const events = [];

  function fmtTime(d) {
    return d.toTimeString().slice(0, 8);
  }

  function add(level, msg, when) {
    const item = { level, msg, t: when instanceof Date ? when : new Date() };
    events.unshift(item);
    if (events.length > MAX_ITEMS) events.pop();
    render();
    return item;
  }

  function render() {
    const list = LIST_EL();
    if (!list) return;
    list.innerHTML = events.map(e => `
      <li data-level="${e.level}">
        <span class="lvl"></span>
        <span class="msg">${escape(e.msg)}</span>
        <span class="ts">${fmtTime(e.t)}</span>
      </li>`).join('');
    const count = COUNT_EL();
    if (count) count.textContent = `${events.length} event${events.length === 1 ? '' : 's'}`;
  }

  function escape(s) {
    return String(s).replace(/[<&>]/g, (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;' }[c]));
  }

  function clear() {
    events.length = 0;
    render();
  }

  window.PyroLog = { add, clear, all: () => events.slice() };
})();
