// Every component on its own, in an ordinary page: modern mode.
import { useId, useMemo, useState, type ReactNode } from 'react';
import {
  BigText,
  bitmapToMasks,
  Divider,
  Frame,
  FunctionKeys,
  InputField,
  KeyHint,
  Menu,
  Mosaic,
  ProgressBar,
  StatusRow,
  Table,
  TextArea,
  Title,
  type MosaicImage,
} from '../src';
import { docs } from './links';

/** A heart at sixel resolution: 12 × 9 sixels, so 6 × 3 cells. */
const HEART = [
  '..###..###..',
  '.#####.####.',
  '############',
  '############',
  '.##########.',
  '..########..',
  '...######...',
  '....####....',
  '.....##.....',
];

function heart(): MosaicImage {
  const masks = bitmapToMasks(HEART);
  return { cols: 6, rows: 3, cells: masks.map((row) => row.map((mask) => ({ mask, fg: 1, bg: 0 }))) };
}

function Card({ name, anchor, children, description }: { name: string; anchor: string; description: string; children: ReactNode }) {
  return (
    <article className="demo-card">
      <h3>
        <a href={docs(anchor)}>
          <code>{name}</code>
        </a>
      </h3>
      <p className="demo-note">{description}</p>
      <div className="demo-card-body">{children}</div>
    </article>
  );
}

const COMPONENTS = 'components-on-the-screen-or-on-their-own';

export function Gallery() {
  const [choice, setChoice] = useState<string | null>(null);
  const [key, setKey] = useState<string | null>(null);
  const [progress, setProgress] = useState(45);
  const progressId = useId();
  const picture = useMemo(heart, []);

  return (
    <section className="demo-gallery" aria-labelledby="gallery-heading">
      <h2 id="gallery-heading">Components on their own</h2>
      <p className="demo-note">
        Every component also works outside a screen, in an ordinary page, with the Videotex font and colors. On a
        screen, the same components are drawn with its cells.
      </p>
      <div className="demo-gallery-grid">
        <Card name="Title" anchor={COMPONENTS} description="A heading in double-size characters.">
          <Title level={4} size="double-height" fg="cyan">
            Weather
          </Title>
        </Card>
        <Card name="BigText" anchor={COMPONENTS} description="Mosaic letters drawn from the font, one sixel per dot.">
          <BigText scale={2}>HELLO</BigText>
        </Card>
        <Card name="StatusRow" anchor={COMPONENTS} description="The service row, with a message for screen readers.">
          <StatusRow left="NEWS" message="Saved" right="1/3" />
        </Card>
        <Card name="KeyHint" anchor={COMPONENTS} description="A function key and what it does. A button with onPress.">
          <div className="demo-row">
            <KeyHint name="next" onPress={() => setKey('Next')}>
              next page
            </KeyHint>
            <KeyHint name="send" onPress={() => setKey('Send')}>
              send
            </KeyHint>
          </div>
          <p className="demo-note" role="status">
            {key ? `${key} pressed.` : ''}
          </p>
        </Card>
        <Card name="Menu" anchor={COMPONENTS} description="Numbered choices: arrow keys, digits, Enter or a click.">
          <Menu items={['News', 'Weather', 'Trains']} aria-label="Example menu" onSelect={(i) => setChoice(['News', 'Weather', 'Trains'][i] ?? null)} />
          <p className="demo-note" role="status">
            {choice ? `${choice} chosen.` : ''}
          </p>
        </Card>
        <Card name="InputField" anchor={COMPONENTS} description="A fixed-length input zone, digits only if needed.">
          <InputField label="Postcode" size={5} type="digits" defaultValue="75" />
        </Card>
        <Card name="TextArea" anchor={COMPONENTS} description="Several lines that wrap character by character.">
          <TextArea label="Message" width={16} rows={3} defaultValue="Lines wrap after 16 characters." />
        </Card>
        <Card name="Table" anchor={COMPONENTS} description="Columns, alignment, colors and dot leaders.">
          <Table
            caption="Departures"
            leader="."
            columns={[
              { header: 'Train', width: 10 },
              { header: 'Time', width: 5, align: 'right', fg: 'yellow' },
            ]}
            rows={[
              ['Lyon', '08:15'],
              ['Lille', '09:02'],
            ]}
          />
        </Card>
        <Card name="ProgressBar" anchor={COMPONENTS} description="A mosaic bar that moves by half a cell.">
          <ProgressBar label="Download" value={progress} width={12} showValue />
          <label className="demo-range" htmlFor={progressId}>
            Value
            <input id={progressId} type="range" min={0} max={100} value={progress} onChange={(e) => setProgress(Number(e.target.value))} />
          </label>
        </Card>
        <Card name="Frame" anchor={COMPONENTS} description="A mosaic border, named by its title.">
          <Frame title="Help" fg="magenta">
            <p>Press Guide on any page.</p>
          </Frame>
        </Card>
        <Card name="Divider" anchor={COMPONENTS} description="A line of mosaics: thin, thick or dashed.">
          <Divider />
          <Divider thickness="thick" fg="red" />
          <Divider disjoint fg="cyan" />
        </Card>
        <Card name="Mosaic" anchor="mosaic-and-the-image-converter" description="A picture made of 2 × 3 mosaic characters.">
          <Mosaic data={picture} alt="A red heart" scale={4} />
        </Card>
        <Card name="FunctionKeys" anchor="functionkeys" description="The 8 Minitel keys, compact here, with the names printed on a Minitel.">
          <FunctionKeys layout="compact" labels="fr" onKey={(name) => setKey(name)} />
        </Card>
      </div>
    </section>
  );
}
