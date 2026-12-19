import type { Torrent } from '@/domain/library';
import { size } from '@/domain/format';
import { useStrings } from '@/i18n';
import { Key } from '@/ui/Key';
import { Sheet } from '@/ui/Sheet';
import { Txt } from '@/ui/Txt';

type Props = {
  torrent: Torrent;
  isOpen: boolean;
  onClose: () => void;
  onRemove: (deleteFiles: boolean) => void;
};

/** The only action that cannot be undone, so it asks, and says what goes with it. */
export function RemoveSheet({ torrent, isOpen, onClose, onRemove }: Props) {
  const strings = useStrings();
  const { remove, common } = strings;
  return (
    <Sheet
      isOpen={isOpen}
      onClose={onClose}
      closeLabel={common.cancel}
      title={remove.title(torrent.name)}
    >
      <Txt size={13.5} color="ink2" leading={1.4}>
        {remove.text}
      </Txt>
      <Key size="large" title={remove.keep} onPress={() => onRemove(false)} />
      <Key
        size="large"
        look="error"
        icon="trash"
        title={
          torrent.completed > 0
            ? remove.delete(size(torrent.completed, strings.numbers))
            : remove.deleteNoSize
        }
        onPress={() => onRemove(true)}
      />
      <Key title={common.cancel} onPress={onClose} />
    </Sheet>
  );
}
