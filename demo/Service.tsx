import {
  BigText,
  Divider,
  Frame,
  InputField,
  KeyHint,
  Menu,
  Mosaic,
  ProgressBar,
  StatusRow,
  Table,
  TextArea,
  Title,
} from '../src';
import type { Picture } from './MosaicConverter';
import {
  COMPONENT_NAMES,
  hintsFor,
  keyRows,
  MENU_ITEMS,
  SEQUENCE,
  statusRight,
  TITLES,
  type DemoAction,
  type DemoState,
} from './pages';

export interface ServiceProps {
  readonly state: DemoState;
  readonly dispatch: (action: DemoAction) => void;
  /** The picture made with the converter, for the picture page. */
  readonly shown: Picture | null;
  /** Names of the keys in the hints, as on the function keys. */
  readonly labels: 'en' | 'fr';
}

/** The components placed on the screen of the fictional service, page by page. */
export function Service({ state, dispatch, shown, labels }: ServiceProps) {
  const { page } = state;
  return (
    <>
      <StatusRow left="VIDEOTEX-UI" message={state.message} right={statusRight(page)} />
      {page === 'home' ? (
        <>
          <Title level={3} row={3} col={2} bg="blue">
            {TITLES.home}
          </Title>
          <Title level={4} row={16} col={2} size="double-height" fg="cyan">
            MAIN MENU
          </Title>
          <Menu row={18} col={2} items={MENU_ITEMS} aria-label="Main menu" onSelect={(index) => dispatch({ type: 'open', index })} />
          <InputField
            row={23}
            col={15}
            size={1}
            type="digits"
            label={`Your choice, 1 to ${SEQUENCE.length - 1}`}
            value={state.choice}
            onChange={(value) => dispatch({ type: 'input', value })}
            autoFocus
          />
        </>
      ) : page === 'messages' ? (
        <BigText level={3} row={1} col={2} bg="blue">
          {TITLES.messages}
        </BigText>
      ) : (
        <Title level={3} row={3} col={2} size="double-height" bg="blue">
          {TITLES[page]}
        </Title>
      )}
      {page === 'components' && (
        <Table
          caption="Components"
          row={5}
          col={3}
          leader="."
          columns={[{ width: 22 }, { width: 5, fg: 'green' }]}
          rows={COMPONENT_NAMES.map((name) => [name, 'ready'])}
        />
      )}
      {page === 'keys' && (
        <Table
          caption="Function keys"
          row={5}
          col={2}
          spacing={2}
          columns={[
            { header: 'Key', width: 11, fg: 'yellow' },
            { header: 'On a Minitel', width: 14, fg: 'green' },
            { header: 'Keyboard', width: 10 },
          ]}
          rows={keyRows()}
        />
      )}
      {page === 'messages' && (
        <>
          <TextArea
            row={8}
            col={2}
            width={36}
            rows={3}
            label="Your message"
            value={state.draft}
            onChange={(value) => dispatch({ type: 'draft', value })}
            readOnly={state.sending}
            autoFocus
          />
          <ProgressBar row={12} col={2} width={30} label="Sending" value={state.progress} showValue />
          <Table
            caption="Sent messages"
            row={14}
            col={2}
            columns={[
              { header: 'No.', width: 3, align: 'right', fg: 'cyan' },
              { header: 'Sent messages', width: 32 },
            ]}
            rows={state.sent.map((text, i) => [String(state.sent.length - i), text])}
          />
        </>
      )}
      {page === 'guide' && <Frame row={5} col={1} height={14} width={38} title="HOW IT WORKS" />}
      {page === 'picture' && shown && (
        <Mosaic row={5} col={0} cols={40} rows={16} src={shown.url} dither={shown.dither} alt={`${shown.name}, as a mosaic`} />
      )}
      {page !== 'home' && <Divider row={22} />}
      {hintsFor(page).map(([key, text, row, col]) => (
        <KeyHint key={key} name={key} labels={labels} row={row} col={col} onPress={() => dispatch({ type: 'key', key })}>
          {text}
        </KeyHint>
      ))}
    </>
  );
}
