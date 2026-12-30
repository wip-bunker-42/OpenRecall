// Cheerio's selector engine expects the node predicates exported by domutils 3.
export * from 'domutils';
export { isTag, isCDATA, isText, isComment, isDocument, hasChildren } from 'domhandler';
