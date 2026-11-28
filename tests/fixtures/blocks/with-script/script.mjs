// 夹具脚本：S2 只登记与校验字节，不执行；初始化协议在 S5 定义。
export function init({ root }) {
  const node = root.querySelector('.demo-script');
  if (node) node.classList.add('demo-script-ready');
}
