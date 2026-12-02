import { Html, Head, Main, NextScript } from 'next/document';

export default function Document() {
  return (
    // 页面语言由 FastGPT 的 i18n 管理；浏览器翻译替换文本节点会破坏 React 的 DOM 引用。
    <Html translate="no">
      <Head>
        <meta name="google" content="notranslate" />
      </Head>
      <body>
        <Main />
        <NextScript />
      </body>
    </Html>
  );
}
