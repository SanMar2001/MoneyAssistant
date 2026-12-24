import type { ReactNode } from "react";
import ReactMarkdown, { type Components } from "react-markdown";
import remarkGfm from "remark-gfm";

// The page already has its <h1>; model headings stay below it.
function Heading({ children }: { children?: ReactNode }) {
  return <h2 className="font-medium">{children}</h2>;
}

const components: Components = {
  h1: Heading,
  h2: Heading,
  h3: Heading,
  h4: Heading,
  h5: Heading,
  h6: Heading,
  // Wide tables scroll inside the message, also with the keyboard.
  table: ({ children }) => (
    <div className="overflow-x-auto" tabIndex={0}>
      <table className="w-full text-base">{children}</table>
    </div>
  ),
};

/**
 * Model output is untrusted. react-markdown builds React elements and leaves raw
 * HTML inert; links and images are dropped so a reply cannot send data elsewhere.
 */
export function Markdown({ text }: { text: string }) {
  return (
    <div className="flex flex-col gap-3 wrap-anywhere [&_blockquote]:border-l [&_blockquote]:border-line [&_blockquote]:pl-4 [&_code]:font-mono [&_code]:text-base [&_ol]:list-decimal [&_ol]:pl-6 [&_p]:whitespace-pre-line [&_pre]:overflow-x-auto [&_td]:border-t [&_td]:border-line [&_td]:py-2 [&_td]:pr-4 [&_td]:whitespace-nowrap [&_th]:py-2 [&_th]:pr-4 [&_th]:text-left [&_th]:font-medium [&_th]:whitespace-nowrap [&_ul]:list-disc [&_ul]:pl-6">
      <ReactMarkdown
        components={components}
        disallowedElements={["a", "img"]}
        remarkPlugins={[[remarkGfm, { singleTilde: false }]]}
        unwrapDisallowed
      >
        {text}
      </ReactMarkdown>
    </div>
  );
}
