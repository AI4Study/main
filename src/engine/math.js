(() => {
  const escape = text => text.replace(/[&<>"']/g, c => ({'&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;'}[c]));
  const blockPattern = /^(?: {0,3}\$\$([^\S\r\n]*[\s\S]+?)\$\$(?=[\t ]*(?:\n|$))| {0,3}\\\[([\s\S]+?)\\\](?=[\t ]*(?:\n|$))| {0,3}(\\begin\{(align\*?|equation\*?|gather\*?|alignat\*?)\}[\s\S]+?\\end\{\4\}))[ \t]*(?:\n|$)/;
  const inlinePattern = /^(?:\\\(((?:[^\\\n]|\\(?!\))[^\n])+?)\\\)|\$(?!\$|\s)((?:\\[^\n]|[^\\$\n\x60])+?)(?<!\s)\$(?![$\d]))/;
  const doubled = /^(?:\$\$([\s\S]+?)\$\$|\\\[([\s\S]+?)\\\])/;

  function formula(tex, display, raw) {
    try {
      return katex.renderToString(tex, { displayMode: display, throwOnError: true, trust: false, strict: 'ignore', maxSize: 20, maxExpand: 500 });
    } catch {
      return '<code class="math-source">' + escape(raw.trim()) + '</code>';
    }
  }
  function token(source, name, display, pattern) {
    const match = pattern.exec(source);
    const tex = match?.slice(1).find(value => value !== undefined)?.trim();
    if (tex) return { type: name, raw: match[0], tex, display };
  }
  function render(token) {
    return formula(token.tex, token.display, token.raw);
  }
  let parser = null;
  const sanitizer = { ADD_TAGS: ['annotation'], ADD_ATTR: ['encoding'] };
  const heading = { heading({depth,tokens}) {
    const level = Math.min(6,depth+1);
    return '<h'+level+'>'+this.parser.parseInline(tokens)+'</h'+level+'>\n';
  } };
  if (window.marked?.Marked) {
    parser = new marked.Marked({ breaks: true, gfm: true, renderer:heading, extensions: [
      {
        name: 'studyDisplayMath', level: 'block',
        start: source => {
          const match = /(?:^|\n) {0,3}(?:\$\$|\\\[|\\begin\{)/.exec(source);
          return match ? match.index + Number(match[0].startsWith('\n')) : -1;
        },
        tokenizer: source => token(source, 'studyDisplayMath', true, blockPattern),
        renderer: render,
      },
      {
        name: 'studyInlineMath', level: 'inline',
        start: source => source.search(/\\(?=[([])|\$/),
        tokenizer(source) {
          if (/^\$\d[\d,.]*(?:[。！？；，]|[ \t]+(?:\p{Script=Han}|[a-zA-Z]{2,}\b))/u.test(source)) return;
          return token(source, 'studyInlineMath', true, doubled) || token(source, 'studyInlineMath', false, inlinePattern);
        },
        renderer: render,
      },
    ]});
  }
  window.StudyMath = {
    markdown(value) {
      const text = String(value ?? '');
      try {
        const html = parser?.parse(text) ?? marked.parse(text, { breaks: true, gfm: true });
        return DOMPurify.sanitize(html, sanitizer);
      } catch {
        return escape(text).replace(/\n/g, '<br>');
      }
    },
    inline(value) {
      const text = String(value ?? '');
      try { return DOMPurify.sanitize(parser.parseInline(text), sanitizer); }
      catch { return escape(text); }
    },
    formula,
  };
})();
