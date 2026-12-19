import React from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import remarkMath from 'remark-math';
import rehypeKatex from 'rehype-katex';

interface MarkdownMathProps {
  children: string;
}

/**
 * Safely renders Markdown with GFM tables/code AND textbook KaTeX math ($...$ and $$...$$).
 */
export const MarkdownMath: React.FC<MarkdownMathProps> = ({ children }) => {
  // Normalize common \[...\] and \(...\) delimiters emitted by LLMs into remark-math's $$...$$ / $...$
  const normalized = (children || '')
    .replace(/\\\[([\s\S]*?)\\\]/g, (_, inner) => `\n$$\n${inner.trim()}\n$$\n`)
    .replace(/\\\(([\s\S]*?)\\\)/g, (_, inner) => `$${inner.trim()}$`);

  return (
    <ReactMarkdown
      remarkPlugins={[remarkGfm, remarkMath]}
      rehypePlugins={[[rehypeKatex, { strict: false, throwOnError: false }]]}
    >
      {normalized}
    </ReactMarkdown>
  );
};
