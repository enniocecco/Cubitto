import * as Clipboard from 'expo-clipboard';
import { File } from 'expo-file-system';
import { useEffect, useMemo, useState } from 'react';
import { KeyboardAvoidingView, Pressable, StyleSheet, View } from 'react-native';

import type { SaveSettings, TorrentPreview, TorrentSource } from '@/api/types';
import { shortName } from '@/domain/address';
import { destinationFolder, isInside } from '@/domain/destination';
import { arrangeFiles } from '@/domain/files';
import { size } from '@/domain/format';
import { isMagnet, magnetName } from '@/domain/magnet';
import { useStrings } from '@/i18n';
import { useSession, useSessionState } from '@/session/react';
import { Field } from '@/ui/Field';
import { FormScroll } from '@/ui/FormScroll';
import { Icon } from '@/ui/Icon';
import { Key } from '@/ui/Key';
import { Card, Dock, Notice, TitleBar } from '@/ui/layout';
import { Segments } from '@/ui/Segments';
import { Sheet } from '@/ui/Sheet';
import { useTheme } from '@/ui/theme';
import { useToast } from '@/ui/Toast';
import { ToggleRow } from '@/ui/Toggle';
import { Txt } from '@/ui/Txt';

import { useAttempt, useBusy } from './actions';
import { FileRow, FileRows } from './FileRows';
import { usePreview, type Preview } from './usePreview';

type Origin = 'magnet' | 'file';

type PickedFile = {
  /** Null when the phone does not tell. */
  name: string | null;
  content: Blob;
};

/** The system's file chooser, by default. */
export type PickFile = () => Promise<PickedFile | null>;

const pickFromPhone: PickFile = async () => {
  // Not every app that offers files knows the type of a .torrent: the server tells if it is one.
  const { result } = await File.pickFileAsync();
  // Some apps on Android give a code, like "msf:19", in the place of the name.
  return result && { name: /\.\w+$/.test(result.name) ? result.name : null, content: result };
};

type Props = { onClose: () => void; pickFile?: PickFile };

export function AddScreen({ onClose, pickFile = pickFromPhone }: Props) {
  const strings = useStrings();
  const session = useSession();
  const toast = useToast();
  const attempt = useAttempt();
  const { isBusy, whileBusy } = useBusy();
  const address = useSessionState((state) => state.address);
  const torrents = useSessionState((state) => state.library.torrents);
  const canChooseFiles = useSessionState((state) => state.features?.filePriorities ?? false);

  const [origin, setOrigin] = useState<Origin>('magnet');
  const [link, setLink] = useState('');
  const [file, setFile] = useState<PickedFile | null>(null);
  const [skipped, setSkipped] = useState<ReadonlySet<number>>(new Set());
  const [category, setCategory] = useState('');
  const [start, setStart] = useState(true);

  const source = useMemo((): TorrentSource | null => {
    if (origin === 'file') {
      return file && { kind: 'file', name: file.name ?? 'file.torrent', content: file.content };
    }
    return isMagnet(link) ? { kind: 'magnet', link: link.trim() } : null;
  }, [origin, link, file]);
  const preview = usePreview(source);
  const content = preview.status === 'ready' ? preview.content : null;

  // The choice of the files belongs to one torrent: with another one it starts over.
  const [choiceFor, setChoiceFor] = useState(source);
  if (choiceFor !== source) {
    setChoiceFor(source);
    setSkipped(new Set());
  }

  const name =
    content?.name ??
    (source?.kind === 'magnet' ? magnetName(source.link) : file?.name) ??
    strings.add.unnamed;
  const isAlreadyThere = content !== null && torrents.has(content.hash);
  const hasNoFiles = content !== null && skipped.size === content.files.length;
  const canAdd = source !== null && preview.status !== 'invalid' && !isAlreadyThere && !hasNoFiles;

  const paste = async () => {
    const text = (await Clipboard.getStringAsync()).trim();
    if (isMagnet(text)) setLink(text);
    else toast(strings.add.nothingToPaste);
  };

  const submit = async () => {
    if (!source) return;
    const isAdded = await attempt(
      () => session.add({ source, category, start, skippedFiles: skipped }),
      strings.add.added(name),
    );
    if (isAdded) onClose();
  };

  return (
    <KeyboardAvoidingView behavior="padding" style={styles.fill}>
      <TitleBar
        title={strings.add.title}
        icon="close"
        closeLabel={strings.common.close}
        onClose={onClose}
      >
        <Txt size={12} weight="mono" color="ink2" numberOfLines={1} style={styles.shrink}>
          {address ? shortName(address) : ''}
        </Txt>
      </TitleBar>
      <FormScroll style={styles.content}>
        <Segments<Origin>
          label={strings.add.sourceLabel}
          value={origin}
          onChange={setOrigin}
          segments={[
            { value: 'magnet', title: strings.add.magnet },
            { value: 'file', title: strings.add.file },
          ]}
        />
        {origin === 'magnet' ? (
          <Field
            title={strings.add.magnetField}
            label={strings.add.magnetField}
            value={link}
            onChangeText={setLink}
            placeholder="magnet:?xt=urn:btih:…"
            returnKeyType="done"
          >
            <Key
              title={strings.add.paste}
              label={strings.add.pasteLabel}
              onPress={() => void paste().catch(() => toast(strings.add.nothingToPaste))}
            />
          </Field>
        ) : (
          <FileBox
            name={file && (file.name ?? strings.add.fileChosen)}
            onPress={() =>
              void pickFile()
                .then((picked) => picked && setFile(picked))
                .catch(() => toast(strings.add.notTorrent))
            }
          />
        )}
        {origin === 'magnet' && link.trim() !== '' && !source && (
          <Notice tone="error" title={strings.add.notMagnet} />
        )}
        {isAlreadyThere && <Notice tone="stall" title={strings.add.alreadyThere} />}
        {source && (
          <Contents
            name={name}
            preview={preview}
            skipped={skipped}
            onSkippedChange={canChooseFiles ? setSkipped : null}
          />
        )}
        <Options
          category={category}
          onCategoryChange={setCategory}
          start={start}
          onStartChange={setStart}
        />
      </FormScroll>
      <Dock>
        <Key
          size="large"
          look="primary"
          title={
            isBusy ? strings.add.submitting : strings.add.submit(address ? shortName(address) : '')
          }
          onPress={() => void whileBusy(submit)}
          disabled={!canAdd}
          isBusy={isBusy}
        />
      </Dock>
    </KeyboardAvoidingView>
  );
}

function FileBox({ name, onPress }: { name: string | null; onPress: () => void }) {
  const theme = useTheme();
  const { add } = useStrings();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      style={[styles.fileBox, { backgroundColor: theme.wellSoft, borderColor: theme.borderStrong }]}
    >
      <Icon name="document" color={theme.ink} />
      <Txt size={14} weight={700} style={styles.center}>
        {name ?? add.chooseFile}
      </Txt>
      <Txt size={12.5} color="ink2" style={styles.center}>
        {name ? add.chooseAnother : add.chooseFileHint}
      </Txt>
    </Pressable>
  );
}

type ContentsProps = {
  name: string;
  preview: Preview;
  skipped: ReadonlySet<number>;
  /** Null when the server does not take the choice. */
  onSkippedChange: ((skipped: ReadonlySet<number>) => void) | null;
};

function Contents({ name, preview, skipped, onSkippedChange }: ContentsProps) {
  const theme = useTheme();
  const strings = useStrings();
  const { add, common, numbers } = strings;
  const content = preview.status === 'ready' ? preview.content : null;
  const entries = useMemo(
    () => arrangeFiles(content?.files.map((file, index) => ({ ...file, index })) ?? []),
    [content],
  );
  if (preview.status === 'invalid') return <Notice tone="error" title={add.notTorrent} isAlert />;

  const row = (
    label: string,
    files: readonly (TorrentPreview['files'][number] & { index: number })[],
    isFirst: boolean,
  ) => {
    const left = files.filter((file) => skipped.has(file.index)).length;
    const bytes = size(
      files.reduce((sum, file) => sum + file.size, 0),
      numbers,
    );
    const toggle = () => {
      const next = new Set(skipped);
      for (const { index } of files) {
        if (left === 0) next.add(index);
        else next.delete(index);
      }
      onSkippedChange?.(next);
    };
    return (
      <FileRow
        look={left === 0 ? 'checked' : left === files.length ? 'empty' : 'partly'}
        name={label}
        detail={files.length === 1 ? bytes : `${common.files(files.length)} · ${bytes}`}
        onPress={onSkippedChange ? toggle : undefined}
        isFirst={isFirst}
        accessibility={{
          accessibilityRole: 'checkbox',
          accessibilityState: {
            checked: left === 0 ? true : left === files.length ? false : 'mixed',
          },
        }}
      />
    );
  };

  const total = content?.files.reduce((sum, file) => sum + file.size, 0) ?? 0;
  const hint = {
    unsupported: add.noPreview,
    searching: add.searching,
    failed: add.previewFailed,
    ready: content && skipped.size === content.files.length ? add.chooseSome : null,
    none: null,
  }[preview.status];
  return (
    <Card>
      <View style={styles.previewHead}>
        <Txt size={16} weight={700} tracking={-15} style={styles.previewName}>
          {name}
        </Txt>
        {content && (
          <Txt size={12.5} weight={600} color="ink2">
            {`${size(total, numbers)} · ${common.files(content.files.length)}`}
          </Txt>
        )}
      </View>
      {hint !== null && (
        <View style={[styles.hint, { borderColor: theme.border }]}>
          <Txt size={13} color="ink2" leading={1.4} accessibilityLiveRegion="polite">
            {hint}
          </Txt>
        </View>
      )}
      {entries.length > 0 && (
        <View style={{ borderTopWidth: 1, borderColor: theme.border }}>
          <FileRows
            entries={entries}
            renderFile={(label, file, isFirst) => row(label, [file], isFirst)}
            renderGroup={(label, files, isFirst) =>
              row(
                label,
                files.map(({ file }) => file),
                isFirst,
              )
            }
          />
        </View>
      )}
    </Card>
  );
}

type OptionsProps = {
  category: string;
  onCategoryChange: (category: string) => void;
  start: boolean;
  onStartChange: (start: boolean) => void;
};

function Options({ category, onCategoryChange, start, onStartChange }: OptionsProps) {
  const theme = useTheme();
  const strings = useStrings();
  const session = useSession();
  const categories = useSessionState((state) => state.library.categories);
  const free = useSessionState((state) => state.library.totals.free_space_on_disk);
  const [settings, setSettings] = useState<SaveSettings | null>(null);
  const [isChoosing, setIsChoosing] = useState(false);
  const { add, common, numbers } = strings;

  useEffect(() => {
    // Without them the row with the folder is not there, and the server decides as always.
    session.saveSettings().then(setSettings, () => {});
  }, [session]);

  const folder = settings && destinationFolder(settings, categories, category);
  const names = Object.keys(categories).sort((a, b) => a.localeCompare(b));
  const edge = { borderTopWidth: 1, borderColor: theme.border };
  return (
    <Card>
      {settings && folder && (
        <View accessible style={styles.option}>
          <View style={styles.optionName}>
            <Txt size={13.5} weight={600}>
              {add.folder}
            </Txt>
            {isInside(folder, settings.defaultPath) && (
              <Txt size={11.5} color="ink3">
                {add.freeSpace(size(free, numbers))}
              </Txt>
            )}
          </View>
          <Txt size={13} weight="monoBold" style={styles.folder}>
            {folder}
          </Txt>
        </View>
      )}
      {names.length > 0 && (
        <View style={[styles.option, settings && edge]}>
          <Txt size={13.5} weight={600} style={styles.optionName}>
            {add.category}
          </Txt>
          <Key
            label={`${add.category}: ${category || add.noCategory}`}
            look="sunken"
            onPress={() => setIsChoosing(true)}
            style={styles.shrink}
          >
            <Txt size={13.5} weight={700} style={styles.shrink}>
              {category || add.noCategory}
            </Txt>
            <Icon name="down" color={theme.ink2} size={14} />
          </Key>
        </View>
      )}
      <View style={(settings || names.length > 0) && edge}>
        <ToggleRow title={add.startNow} value={start} onChange={onStartChange} />
      </View>

      <Sheet
        isOpen={isChoosing}
        onClose={() => setIsChoosing(false)}
        closeLabel={common.close}
        title={add.category}
      >
        {['', ...names].map((item) => (
          <Key
            key={item}
            title={item || add.noCategory}
            look={item === category ? 'download' : 'plain'}
            icon={item === category ? 'tick' : undefined}
            role="radio"
            isOn={item === category}
            onPress={() => {
              onCategoryChange(item);
              setIsChoosing(false);
            }}
          />
        ))}
      </Sheet>
    </Card>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  shrink: { flexShrink: 1 },
  center: { textAlign: 'center' },
  content: { paddingHorizontal: 14, paddingTop: 12, paddingBottom: 20, gap: 11 },
  fileBox: {
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 14,
    paddingVertical: 18,
    borderWidth: 1.5,
    borderStyle: 'dashed',
    borderRadius: 10,
  },
  previewHead: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'baseline',
    justifyContent: 'space-between',
    columnGap: 8,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  previewName: { flexShrink: 1 },
  hint: { paddingHorizontal: 12, paddingVertical: 10, borderTopWidth: 1 },
  option: {
    minHeight: 48,
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    columnGap: 12,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  optionName: { flexShrink: 0, gap: 1 },
  folder: { flexShrink: 1, textAlign: 'right' },
});
