(() => {
  const escape = text => text.replace(/[&<>"']/g, c => ({'&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;'}[c]));
  const blockPattern = /^(?: {0,3}\$\$([^\S\r\n]*[\s\S]+?)\$\$(?=[\t ]*(?:\n|$))| {0,3}\\\[([\s\S]+?)\\\](?=[\t ]*(?:\n|$))| {0,3}(\\begin\{(align\*?|equation\*?|gather\*?|alignat\*?)\}[\s\S]+?\\end\{\4\}))[ \t]*(?:\n|$)/;
  const inlinePattern = /^(?:\\\(((?:[^\\\n]|\\(?!\))[^\n])+?)\\\)|\$(?!\$|\s)((?:\\[^\n]|[^\\$\n\x60])+?)(?<!\s)\$(?![$\d]))/;
  const doubled = /^(?:\$\$([\s\S]+?)\$\$|\\\[([\s\S]+?)\\\])/;
  // Some models omit delimiters around mixed Unicode/TeX equations. Only infer
  // compact, balanced runs with an explicit TeX command or braced exponent.
  const bareRuns = /[A-Za-z0-9\u0370-\u03ff\\][A-Za-z0-9\u0370-\u03ff\u2200-\u22ff\\^_{}()[\]+*=<>/|.,!−–-]+/gu;
  function bareMath(source) {
    const raw = source.match(new RegExp('^(?:' + bareRuns.source + ')','u'))?.[0]?.replace(/[.,!]+$/,'');
    if (!raw || raw.length > 2000 || !/(?:[\^_]\{|\\(?:d?frac|sqrt|sum|prod|int|lim|Gamma)\b)/.test(raw)) return;
    if (/\.(?:pdf|docx?|pptx?|xlsx?|tex|js|py)\b/i.test(raw)) return;
    const stack = [];
    for (const char of raw) {
      if ('{(['.includes(char)) stack.push(char);
      if ('})]'.includes(char) && stack.pop() !== {'}':'{',')':'(',']':'['}[char]) return;
    }
    if (stack.length) return;
    return { type:'studyBareMath', raw, tex:raw, display:false };
  }

  function formula(tex, display, raw) {
    // Recover uniformly double-escaped TeX commands without changing normal
    // matrix row separators or formulas that already contain valid commands.
    if(!/(?<!\\)\\[A-Za-z]/.test(tex)&&!/(?:begin|end)\{/.test(tex)&&/\\\\(?:frac|tau|mu|mathrm|text|left|right|times|sqrt|sum|int|Omega|approx)\b/.test(tex))tex=tex.replace(/(?<!\\)\\\\(?=[A-Za-z,;!%])/g,'\\');
    try {
      return katex.renderToString(tex, { displayMode: display, throwOnError: true, trust: false, strict: 'ignore', maxSize: 20, maxExpand: 500 });
    } catch {
      return '<span class="math-fallback" title="公式格式暂无法识别，已保留原文"><span class="math-warning">公式未渲染 · </span><code class="math-source">' + escape(String(raw || tex).trim()) + '</code></span>';
    }
  }
  function token(source, name, display, pattern) {
    const match = pattern.exec(source);
    const tex = match?.slice(1).find(value => value !== undefined)?.trim();
    if (tex) return { type: name, raw: match[0], tex, display };
  }
  function render(token) {
    if(token.incomplete)return '<span class="math-fallback" title="公式缺少结尾分隔符，已保留收到的原文"><span class="math-warning">公式不完整 · </span><code class="math-source">'+escape(token.raw.trim())+'</code></span>';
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
        // CommonMark treats a closing Chinese bracket followed by Han text as
        // an invalid emphasis boundary. Keep paired ** meaningful in prose.
        name:'studyChineseStrong', level:'inline',
        start:source=>source.indexOf('**'),
        tokenizer(source) {
          const match=/^\*\*(?!\*)(?=\S)((?:\\[^\n]|`+[^`\n]*`+|[^\\\n])+?)\*\*(?!\*)/.exec(source);
          if(!match||/\s$/.test(match[1])||!/[\p{Script=Han}]/u.test(match[1]+source.slice(match[0].length,match[0].length+1)))return;
          return {type:'studyChineseStrong',raw:match[0],tokens:this.lexer.inlineTokens(match[1])};
        },
        renderer(token) { return '<strong>'+this.parser.parseInline(token.tokens)+'</strong>'; },
      },
      {
        name: 'studyDisplayMath', level: 'block',
        start: source => {
          // Marked calls start() with the first character removed. Matching ^
          // here would misread the $$ inside an opening backtick as a block.
          const match = /\n {0,3}(?:\$\$|\\\[|\\begin\{)/.exec(source);
          return match ? match.index + 1 : -1;
        },
        tokenizer(source) {
          const complete=token(source,'studyDisplayMath',true,blockPattern);
          if(complete)return complete;
          // Do not silently treat a truncated formula as prose or invent its
          // missing content. Keep the next prose paragraph independently parsed.
          const opener=/^ {0,3}(?:\$\$|\\\[)[\t ]*(?:\n|$)/.exec(source);
          if(!opener)return;
          const rest=source.slice(opener[0].length),end=rest.search(/\n[\t ]*\n/);
          const raw=opener[0]+(end<0?rest:rest.slice(0,end));
          return {type:'studyDisplayMath',raw,incomplete:true};
        },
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
      {
        name:'studyBareMath', level:'inline',
        start(source) {
          for (const match of source.matchAll(bareRuns)) if (bareMath(match[0])) return match.index;
          return -1;
        },
        tokenizer:bareMath,
        renderer:render,
      },
    ]});
  }
  function streamPrefix(value){
    const text=String(value??'');
    const delimiters=/(\x60{3,}|~{3,})|(\x60+)|(?<!\\)(?:\$\$|\$|\\[()[\]])/g;
    const closing={'\\(': '\\)', '\\[': '\\]', '$$':'$$', '$':'$'};
    let code='';
    for(let match=delimiters.exec(text);match;match=delimiters.exec(text)){
      const token=match[0];
      if(match[1]||match[2]){
        code=code===token?'':code||token;
        continue;
      }
      if(code||!closing[token])continue;
      const tail=text.slice(match.index);
      const complete=(token==='$'||token==='\\(')?inlinePattern.exec(tail):doubled.exec(tail);
      if(complete){
        delimiters.lastIndex=match.index+complete[0].length;
        continue;
      }
      const inline=token==='$'||token==='\\(';
      if(inline&&/[\r\n]/.test(tail))continue;
      if(token==='$'&&(/^\$\s/.test(tail)||/^\$\d[\d,.]*(?:\s|[。！？；，]|$)/u.test(tail)))continue;
      return text.slice(0,match.index);
    }
    return text;
  }
  window.StudyMath = {
    streamPrefix,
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
