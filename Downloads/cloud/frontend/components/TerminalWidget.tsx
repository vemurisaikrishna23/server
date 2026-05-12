'use client';

import { useEffect, useRef } from 'react';
import type { Socket } from 'socket.io-client';

interface TerminalWidgetProps {
  socket: Socket;
  serverId: string;
  onConnected?: () => void;
  onDisconnected?: () => void;
}

export default function TerminalWidget({
  socket,
  serverId,
  onConnected,
  onDisconnected,
}: TerminalWidgetProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const termRef = useRef<import('@xterm/xterm').Terminal | null>(null);
  const fitAddonRef = useRef<import('@xterm/addon-fit').FitAddon | null>(null);
  const initializedRef = useRef(false);

  useEffect(() => {
    if (!containerRef.current || initializedRef.current) return;
    initializedRef.current = true;

    let term: import('@xterm/xterm').Terminal;
    let fitAddon: import('@xterm/addon-fit').FitAddon;
    let webLinksAddon: import('@xterm/addon-web-links').WebLinksAddon;
    let resizeObserver: ResizeObserver;

    (async () => {
      const { Terminal } = await import('@xterm/xterm');
      const { FitAddon } = await import('@xterm/addon-fit');
      const { WebLinksAddon } = await import('@xterm/addon-web-links');

      if (!containerRef.current) return;

      term = new Terminal({
        theme: {
          background: '#0F0F0F',
          foreground: '#FAFAFA',
          cursor: '#FF8C42',
          cursorAccent: '#000000',
          selectionBackground: 'rgba(255, 140, 66, 0.3)',
          black: '#0a0a0a',
          red: '#EF4444',
          green: '#22C55E',
          yellow: '#FFA463',
          blue: '#3B82F6',
          magenta: '#A855F7',
          cyan: '#06B6D4',
          white: '#FAFAFA',
          brightBlack: '#52525B',
          brightRed: '#F87171',
          brightGreen: '#4ADE80',
          brightYellow: '#FF8C42',
          brightBlue: '#60A5FA',
          brightMagenta: '#C084FC',
          brightCyan: '#22D3EE',
          brightWhite: '#FFFFFF',
        },
        fontFamily: '"JetBrains Mono", "Fira Code", "Cascadia Code", monospace',
        fontSize: 13,
        lineHeight: 1.5,
        cursorBlink: true,
        convertEol: true,
      });

      fitAddon = new FitAddon();
      webLinksAddon = new WebLinksAddon();
      term.loadAddon(fitAddon);
      term.loadAddon(webLinksAddon);
      term.open(containerRef.current);
      fitAddon.fit();

      termRef.current = term;
      fitAddonRef.current = fitAddon;

      const { cols, rows } = term;
      socket.emit('connect-ssh', { serverId, cols, rows });

      socket.on('data', (data: string) => term.write(data));
      socket.on('error', (msg: string) => {
        term.writeln(`\r\n\x1b[31mError: ${msg}\x1b[0m`);
        onDisconnected?.();
      });
      socket.on('disconnected', () => {
        term.writeln('\r\n\x1b[33mDisconnected\x1b[0m');
        onDisconnected?.();
      });

      term.onData((data) => socket.emit('data', data));

      // Throttle resizes via rAF and bail when dims haven't changed.
      // A naïve ResizeObserver here can feedback-loop with flex/sticky/overflow
      // parents — each fit() nudges the canvas height, which the parent reacts
      // to, which re-fires the observer, hanging the page.
      let rafId: number | null = null;
      let lastCols = -1;
      let lastRows = -1;
      const scheduleFit = () => {
        if (rafId !== null) return;
        rafId = requestAnimationFrame(() => {
          rafId = null;
          try {
            fitAddon.fit();
            if (term.cols !== lastCols || term.rows !== lastRows) {
              lastCols = term.cols;
              lastRows = term.rows;
              socket.emit('resize', { cols: term.cols, rows: term.rows });
            }
          } catch {}
        });
      };
      resizeObserver = new ResizeObserver(scheduleFit);
      resizeObserver.observe(containerRef.current);

      onConnected?.();
    })();

    return () => {
      resizeObserver?.disconnect();
      socket.off('data');
      socket.off('error');
      socket.off('disconnected');
      termRef.current?.dispose();
      initializedRef.current = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [serverId]);

  return (
    <div
      ref={containerRef}
      className="w-full h-full bg-[#0F0F0F] overflow-hidden p-3"
      style={{ minHeight: '300px' }}
    />
  );
}
