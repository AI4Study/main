// A bounded arithmetic grammar. No JavaScript evaluation, files or network.
export function calculate(expression) {
  if(typeof expression!=='string'||expression.length>1200)throw Error('算式过长或无效');
  const tokens=expression.match(/(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?|[A-Za-z][A-Za-z0-9]*|[^\s]/gi)||[];
  if(tokens.length>256)throw Error('算式过于复杂');
  let at=0,depth=0;
  const finite=value=>{if(!Number.isFinite(value))throw Error('结果不是有限实数');return value;};
  const take=()=>tokens[at++],peek=()=>tokens[at];
  const functions={exp:Math.exp,expm1:Math.expm1,log:Math.log,ln:Math.log,log10:Math.log10,sqrt:Math.sqrt,abs:Math.abs,sin:Math.sin,cos:Math.cos,tan:Math.tan};
  function primary(){
    if(++depth>32)throw Error('算式嵌套过深');
    try{
      const token=take();
      if(token==='('){const value=sum();if(take()!==')')throw Error('括号未闭合');return value;}
      if(/^(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i.test(token||''))return finite(Number(token));
      if(token==='pi')return Math.PI;if(token==='e')return Math.E;
      if(Object.hasOwn(functions,token)){if(take()!=='(')throw Error('函数缺少括号');const value=sum();if(take()!==')')throw Error('函数括号未闭合');return finite(functions[token](value));}
      throw Error('不支持的符号或函数');
    }finally{depth--;}
  }
  function power(){const value=primary();return peek()==='^'?(take(),finite(value**unary())):value;}
  function unary(){if(peek()==='+'){take();return unary();}if(peek()==='-'){take();return -unary();}return power();}
  function product(){let value=unary();while(['*','/'].includes(peek())){const op=take(),right=unary();value=finite(op==='*'?value*right:value/right);}return value;}
  function sum(){let value=product();while(['+','-'].includes(peek())){const op=take(),right=product();value=finite(op==='+'?value+right:value-right);}return value;}
  const value=sum();if(at!==tokens.length)throw Error('算式包含未识别内容');return finite(value);
}

export function compareCalculation(expression,reported) {
  if(typeof reported!=='string'||reported.length>80||!/^[-+]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[-+]?\d+)?$/i.test(reported))throw Error('报告值须为十进制数值字符串');
  const computed=calculate(expression),value=Number(reported);if(!Number.isFinite(value))throw Error('报告值无效');
  const [mantissa,exponent='0']=reported.toLowerCase().split('e');
  if(Math.abs(Number(exponent))>308)throw Error('报告值的精度范围不可复算');
  const decimals=mantissa.includes('.')?mantissa.split('.')[1].length:0;
  const rounding=0.5*10**(Number(exponent)-decimals);
  const tolerance=Math.max(rounding,Number.EPSILON*32*Math.max(1,Math.abs(computed)));
  return {computed,reported,ok:Math.abs(computed-value)<=tolerance,tolerance};
}
