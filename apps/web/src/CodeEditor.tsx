import { javascript } from '@codemirror/lang-javascript';
import { json, jsonParseLinter } from '@codemirror/lang-json';
import { python } from '@codemirror/lang-python';
import { linter, lintGutter } from '@codemirror/lint';
import { EditorState } from '@codemirror/state';
import { oneDark } from '@codemirror/theme-one-dark';
import { basicSetup, EditorView } from 'codemirror';
import { useEffect, useEffectEvent, useRef } from 'react';
import { useTheme } from './preferences.ts';

const darkBackground = EditorView.theme(
  {
    '&, .cm-gutters': { backgroundColor: '#161d26' },
    '.cm-activeLine, .cm-activeLineGutter': { backgroundColor: '#1b232d' },
  },
  { dark: true },
);

interface Props {
  /** Starting text. Later changes come from the user through `onChange`. */
  initialValue: string;
  onChange: (value: string) => void;
  ariaLabel: string;
  language: 'json' | 'javascript' | 'python' | 'text';
}

const checkedJson = () => {
  const parseProblems = jsonParseLinter();
  return [
    json(),
    linter((current) => (current.state.doc.length ? parseProblems(current) : [])),
    lintGutter(),
  ];
};
const languages = { json: checkedJson, javascript, python, text: () => [] };

export const JsonEditor = (props: Omit<Props, 'language'>) => (
  <CodeEditor language="json" {...props} />
);
export function CodeEditor({ initialValue, onChange, ariaLabel, language }: Props) {
  const host = useRef<HTMLDivElement>(null);
  const text = useRef(initialValue);
  const { isDark } = useTheme();
  const changed = useEffectEvent((value: string) => {
    text.current = value;
    onChange(value);
  });

  useEffect(() => {
    const view = new EditorView({
      parent: host.current!,
      state: EditorState.create({
        doc: text.current,
        extensions: [
          basicSetup,
          languages[language](),
          EditorView.lineWrapping,
          EditorView.contentAttributes.of({ 'aria-label': ariaLabel, tabindex: '0' }),
          EditorView.theme({
            '&': { border: '1px solid #8c8c94', borderRadius: '8px', fontSize: '13px' },
            '.cm-content': { minHeight: '240px' },
            '.cm-scroller': { maxHeight: '480px', overflow: 'auto', borderRadius: '8px' },
          }),
          // The theme's own background is too light for its text to be readable enough.
          isDark ? [darkBackground, oneDark] : [],
          EditorView.updateListener.of((update) => {
            if (update.docChanged) changed(update.state.doc.toString());
          }),
        ],
      }),
    });
    return () => view.destroy();
  }, [isDark, ariaLabel, language]);

  return <div ref={host} />;
}
