import { useState } from 'react';
import { Pressable, StyleSheet, View, type AccessibilityProps } from 'react-native';

import type { FileEntry } from '@/domain/files';
import { integer } from '@/domain/format';
import { useStrings } from '@/i18n';
import { Check, type CheckLook } from '@/ui/Check';
import { useTheme } from '@/ui/theme';
import { Txt } from '@/ui/Txt';

/** Some torrents have thousands of files: they are drawn a page at a time. */
const page = 40;

type RowProps = {
  look: CheckLook;
  name: string;
  detail: string;
  right?: string;
  rightColor?: string;
  onPress?: () => void;
  accessibility?: AccessibilityProps;
  isFirst: boolean;
};

export function FileRow({
  look,
  name,
  detail,
  right,
  rightColor = 'ink2',
  onPress,
  accessibility,
  isFirst,
}: RowProps) {
  const theme = useTheme();
  return (
    <Pressable
      onPress={onPress}
      disabled={!onPress}
      accessible
      accessibilityLabel={[name, detail, right].filter(Boolean).join(', ')}
      {...accessibility}
      style={({ pressed }) => [
        styles.row,
        !isFirst && { borderTopWidth: 1, borderColor: theme.border },
        pressed && { backgroundColor: theme.wellSoft },
      ]}
    >
      <Check look={look} />
      <View style={styles.texts}>
        <Txt size={13.5} weight={600} numberOfLines={2}>
          {name}
        </Txt>
        <Txt size={12} color="ink2">
          {detail}
        </Txt>
      </View>
      {right !== undefined && (
        <Txt size={12.5} weight={700} color={rightColor}>
          {right}
        </Txt>
      )}
    </Pressable>
  );
}

type Props<F> = {
  entries: readonly FileEntry<F>[];
  renderFile: (name: string, file: F, isFirst: boolean) => React.ReactNode;
  renderGroup: (
    name: string,
    files: readonly { name: string; file: F }[],
    isFirst: boolean,
  ) => React.ReactNode;
};

export function FileRows<F>({ entries, renderFile, renderGroup }: Props<F>) {
  const strings = useStrings();
  return (
    <Paged
      items={entries}
      render={(entry, index) =>
        entry.kind === 'file'
          ? renderFile(entry.name, entry.file, index === 0)
          : renderGroup(
              entry.kind === 'folder' ? entry.name : strings.files.subtitles,
              entry.files,
              index === 0,
            )
      }
    />
  );
}

type PagedProps<T> = {
  items: readonly T[];
  render: (item: T, index: number) => React.ReactNode;
};

export function Paged<T>({ items, render }: PagedProps<T>) {
  const theme = useTheme();
  const strings = useStrings();
  const [pages, setPages] = useState(1);
  const hidden = items.length - pages * page;
  return (
    <>
      {items.slice(0, pages * page).map((item, index) => (
        <View key={index}>{render(item, index)}</View>
      ))}
      {hidden > 0 && (
        <Pressable
          onPress={() => setPages(pages + 1)}
          accessibilityRole="button"
          style={[styles.more, { borderColor: theme.border }]}
        >
          <Txt size={13} weight={700} color={theme.tones.download.base}>
            {strings.files.showMore(integer(Math.min(page, hidden), strings.numbers))}
          </Txt>
        </Pressable>
      )}
    </>
  );
}

const styles = StyleSheet.create({
  row: {
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 12,
    paddingVertical: 9,
  },
  texts: { flex: 1, gap: 2 },
  more: { minHeight: 48, alignItems: 'center', justifyContent: 'center', borderTopWidth: 1 },
});
