import { MDXRemote } from "next-mdx-remote-client/rsc";
import type {
  MDXRemoteOptions,
  MDXComponents,
} from "next-mdx-remote-client/rsc";
import { Children, isValidElement } from "react";
import remarkGfm from "remark-gfm";

import { CodeBlock } from "@/components/code-block";
import { ExpandableImage } from "@/components/expandable-image";

// Markdown wraps a standalone image in <p>, but ExpandableImage renders a
// <figure> and <dialog>, which can't live inside a paragraph. Unwrap
// paragraphs that contain nothing but images.
function isImageOnlyParagraph(children: React.ReactNode) {
  const nodes = Children.toArray(children).filter(
    (child) => !(typeof child === "string" && child.trim() === ""),
  );
  return (
    nodes.length > 0 &&
    nodes.every(
      (child) =>
        isValidElement<{ src?: unknown }>(child) &&
        typeof child.props.src === "string",
    )
  );
}

// Usable in post markdown: <YouTube id="VIDEO_ID" title="..." caption="..." />
// youtube-nocookie.com doesn't set cookies until the visitor presses play.
function YouTube({
  id,
  title,
  caption,
}: {
  id: string;
  title: string;
  caption?: string;
}) {
  return (
    <figure className="article-video">
      <iframe
        src={`https://www.youtube-nocookie.com/embed/${encodeURIComponent(id)}`}
        title={title}
        loading="lazy"
        allow="accelerometer; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
        referrerPolicy="strict-origin-when-cross-origin"
        allowFullScreen
      />
      {caption ? <figcaption>{caption}</figcaption> : null}
    </figure>
  );
}

const components: MDXComponents = {
  YouTube,
  p: ({ children, ...props }) =>
    isImageOnlyParagraph(children) ? (
      <>{children}</>
    ) : (
      <p {...props}>{children}</p>
    ),
  a: (props) => {
    return (
      <a
        className="underline transition hover:opacity-50"
        {...props}
        rel="noreferrer noopener"
        target={props.href?.startsWith("/") ? undefined : "_blank"}
      >
        {props.children}
      </a>
    );
  },
  // Wide tables scroll inside their own box instead of widening the page.
  table: (props) => (
    <div className="article-table" tabIndex={0} role="group" aria-label="Table">
      <table {...props} />
    </div>
  ),
  pre: ({ children }) => <div className="not-prose">{children}</div>,
  blockquote: (props) => {
    return (
      <blockquote
        {...props}
        className="[&>p]:not-italic [&>p]:before:content-none"
      />
    );
  },
  code: ({ children, className }) => {
    const language = className?.replace(/language-/, "");
    return language ? (
      <CodeBlock language={language}>{children}</CodeBlock>
    ) : (
      <code className="inline-code">{children}</code>
    );
  },
  img: ({ title, src, alt, ...rest }) => {
    if (typeof src !== "string" || src.length === 0) return null;

    return <ExpandableImage src={src} alt={alt} title={title} {...rest} />;
  },
};

export async function CustomMarkdownText({ value }: { value: string }) {
  // GitHub-style tables. A single ~ stays text ("~4 GB"), not strikethrough.
  const options: MDXRemoteOptions = {
    mdxOptions: { remarkPlugins: [[remarkGfm, { singleTilde: false }]] },
  };

  return <MDXRemote source={value} options={options} components={components} />;
}
