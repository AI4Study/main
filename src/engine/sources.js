(() => {
  window.VibeSources = function (root, citations) {
    if (!root || !Array.isArray(citations) || !citations.length) return;
    const byKey = new Map(citations.map(source => [source.key,source]));
    const walker = document.createTreeWalker(root,NodeFilter.SHOW_TEXT);
    const nodes = [];
    for (let node=walker.nextNode();node;node=walker.nextNode()) {
      if (node.nodeValue.includes('【来源:')&&!node.parentElement.closest('button,a,pre,code,svg')) nodes.push(node);
    }
    const details = document.createElement('details');
    details.className = 'answer-sources';
    const heading = document.createElement('summary');
    heading.textContent = '本次资料原文';
    details.append(heading);
    const excerpts = new Map();
    for (const source of citations) {
      const section = document.createElement('section');
      const title = document.createElement('b');
      title.textContent = source.label;
      const text = document.createElement('p');
      text.textContent = source.excerpt;
      text.style.whiteSpace = 'pre-wrap';
      text.style.overflowWrap = 'anywhere';
      section.tabIndex = -1;
      section.append(title,text);
      details.append(section);
      excerpts.set(source.key,section);
    }
    for (const node of nodes) {
      const content = node.nodeValue, fragment = document.createDocumentFragment();
      let offset = 0;
      for (const match of content.matchAll(/【来源:([\w-]+)】/g)) {
        const source = byKey.get(match[1]);
        if (!source) continue;
        fragment.append(content.slice(offset,match.index));
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'linkish';
        button.textContent = source.label;
        button.title = '展开对应的资料原文';
        button.onclick = () => {
          details.open = true;
          const target = excerpts.get(source.key);
          target.focus({preventScroll:true});
          target.scrollIntoView({block:'center'});
        };
        fragment.append(button);
        offset = match.index+match[0].length;
      }
      fragment.append(content.slice(offset));
      node.replaceWith(fragment);
    }
    root.append(details);
  };
})();
