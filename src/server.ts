// videotex-ui/server: Minitel services written with the React components, run on a server.
//
//   import { VideotexSession } from 'videotex-ui/server';
//   const session = new VideotexSession({ send: (bytes) => socket.send(bytes) });
//   session.show(<Screen page={page}><InputField label="Name" row={10} col={8} size={20} /></Screen>);
//   socket.on('message', (data) => session.receive(data));
//
// Pages are drawn with react-dom/server: no DOM, no effects. See renderToPage and VideotexSession.
export { renderToPage, renderToVideotex, type RenderedPage } from './server/render';
export {
  VideotexSession,
  type VideotexContent,
  type VideotexSessionEvent,
  type VideotexSessionOptions,
} from './server/session';
export type { ScreenLayer, VideotexField } from './react/cells';
export { VideotexInputDecoder, type VideotexInput } from './core/input';
