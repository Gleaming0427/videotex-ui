import { useMemo, useState } from 'react';
import { BigText, Divider, FunctionKeys, InputField, KeyHint, Menu, PageBuilder, Screen, StatusRow, Table, Title } from 'videotex-ui';

const SERVICES = ['Weather', 'Trains'];

// Backgrounds, drawn the way a Videotex server writes a page. The components go over them.
function homePage() {
  return new PageBuilder()
    .fill(1, 0, 4, 40, { bg: 'blue' })
    .moveTo(6, 2).print('Choose a service:', { fg: 'cyan' })
    .moveTo(21, 2).print('Your choice:')
    .moveTo(21, 17).print('then ').print(' Send ', { inverse: true, fg: 'green' })
    .build();
}

function servicePage() {
  return new PageBuilder().fill(1, 0, 3, 40, { bg: 'blue' }).build();
}

/** Fictional data. */
function ServiceTable({ service }) {
  if (service === 'Weather') {
    return (
      <Table
        caption="Weather"
        row={6}
        col={2}
        spacing={2}
        columns={[
          { header: 'City', width: 14 },
          { header: 'Sky', width: 10, fg: 'cyan' },
          { header: '°C', width: 4, align: 'right', fg: 'yellow' },
        ]}
        rows={[
          ['Paris', 'Sunny', '12'],
          ['Lyon', 'Cloudy', '9'],
          ['Marseille', 'Windy', '15'],
          ['Lille', 'Rain', '7'],
        ]}
      />
    );
  }
  return (
    <Table
      caption="Departures"
      row={6}
      col={2}
      spacing={2}
      leader="."
      columns={[
        { header: 'Train', width: 20 },
        { header: 'Time', width: 5, align: 'right', fg: 'yellow' },
      ]}
      rows={[
        ['Lyon', '08:15'],
        ['Lille', '09:02'],
        ['Bordeaux', '10:30'],
      ]}
    />
  );
}

export function App() {
  // 'home', or the name of a service.
  const [page, setPage] = useState('home');
  const [choice, setChoice] = useState('');
  const [message, setMessage] = useState('');
  const background = useMemo(() => (page === 'home' ? homePage() : servicePage()), [page]);

  const open = (index) => {
    const service = SERVICES[index];
    if (!service) return setMessage('Type 1 or 2');
    setPage(service);
    setChoice('');
    setMessage('');
  };

  // The function keys: buttons under the screen, or Enter, Home, Page Up… on a keyboard.
  const onKey = (key) => {
    if (key === 'send' && page === 'home') open(Number(choice) - 1);
    else if (key === 'index' || key === 'back') {
      setPage('home');
      setMessage('');
    } else if (key === 'correction' || key === 'cancel') setChoice('');
  };

  return (
    <main style={{ maxWidth: 720, margin: '0 auto', padding: 16 }}>
      <Screen page={background} revealKey={page} baud={1200} crt aria-label="Example service">
        <StatusRow left="MY SERVICE" message={message} right={page === 'home' ? '' : page.toUpperCase()} />
        {page === 'home' ? (
          <>
            <BigText level={1} row={1} col={2} bg="blue">
              HELLO
            </BigText>
            <Menu row={8} col={2} spacing={2} items={SERVICES} onSelect={open} />
            <InputField row={21} col={15} size={1} type="digits" label="Your choice" value={choice} onChange={setChoice} autoFocus />
            <KeyHint name="send" row={23} col={2} onPress={() => onKey('send')}>
              open the service
            </KeyHint>
          </>
        ) : (
          <>
            <Title level={1} row={3} col={2} size="double-height" bg="blue">
              {page.toUpperCase()}
            </Title>
            <ServiceTable service={page} />
            <KeyHint name="index" row={23} col={2} onPress={() => onKey('index')}>
              back to the menu
            </KeyHint>
          </>
        )}
        <Divider row={22} />
      </Screen>
      <FunctionKeys shortcuts onKey={onKey} style={{ margin: '16px auto 0' }} />
    </main>
  );
}
