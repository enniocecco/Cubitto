import { useRef, useState } from 'react';
import { Keyboard, KeyboardAvoidingView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ServerError } from '@/api/errors';
import type { Credentials } from '@/api/types';
import { parseAddress, portOf, shortName, type Protocol } from '@/domain/address';
import { useStrings } from '@/i18n';
import { useSession } from '@/session/react';
import { Field, FieldTitle, type FieldHandle } from '@/ui/Field';
import { FormScroll } from '@/ui/FormScroll';
import { Key } from '@/ui/Key';
import { Card, Dock, Dot, Notice } from '@/ui/layout';
import { Mark } from '@/ui/Mark';
import { Segments } from '@/ui/Segments';
import { useTheme } from '@/ui/theme';
import { useToast } from '@/ui/Toast';
import { Txt, useLargeText } from '@/ui/Txt';

import { useBusy } from './actions';
import { messageFor, type Message } from './failure';

type Access = Credentials['kind'];

type Props = {
  onConnected?: () => void;
  /** Only when there is already a server to go back to. */
  onClose?: () => void;
};

export function ConnectScreen({ onConnected, onClose }: Props) {
  const { connect, common } = useStrings();
  const strings = useStrings();
  const session = useSession();
  const toast = useToast();
  const { top } = useSafeAreaInsets();
  const { isBusy, whileBusy } = useBusy();

  const isLarge = useLargeText();

  const [saved] = useState(() => session.getProfile());
  const [protocol, setProtocol] = useState<Protocol>(saved?.address.protocol ?? 'http');
  const [host, setHost] = useState(saved?.address.host ?? '');
  const [access, setAccess] = useState<Access>(saved?.credentials.kind ?? 'password');
  const [username, setUsername] = useState(
    saved?.credentials.kind === 'password' ? saved.credentials.username : '',
  );
  const [password, setPassword] = useState('');
  const [apiKey, setApiKey] = useState('');
  const [problem, setProblem] = useState<Message | null>(null);
  const firstField = useRef<FieldHandle>(null);
  const passwordField = useRef<FieldHandle>(null);

  const address = parseAddress(host, protocol);
  const retype = saved ? connect.retype : undefined;

  const changeHost = (text: string) => {
    // A whole address, pasted from the browser, says its protocol too.
    const pasted = text.includes('://') ? parseAddress(text, protocol) : null;
    setHost(pasted?.host ?? text);
    if (pasted) setProtocol(pasted.protocol);
  };

  const submit = async () => {
    Keyboard.dismiss();
    setProblem(null);
    if (!address) return setProblem(connect.badAddress);
    const isFilled = access === 'apiKey' ? apiKey.trim() : username.trim() && password;
    if (!isFilled) {
      const title = access === 'apiKey' ? connect.fillInKey : connect.fillIn;
      return setProblem({ title, text: '' });
    }
    const credentials: Credentials =
      access === 'apiKey'
        ? { kind: 'apiKey', key: apiKey.trim() }
        : { kind: 'password', username: username.trim(), password };
    const profile = { address, credentials };
    try {
      await session.connect(profile);
    } catch (error) {
      // The server has its own errors. What is left is the phone, that could not save.
      const isServer = error instanceof ServerError;
      return setProblem(isServer ? messageFor(error, profile, strings) : connect.keychainFailed);
    }
    toast(connect.connected(shortName(address)));
    onConnected?.();
  };
  const go = () => void whileBusy(submit);

  return (
    <KeyboardAvoidingView behavior="padding" style={[styles.fill, { paddingTop: top }]}>
      <FormScroll style={styles.content}>
        <View style={styles.hero}>
          <Mark size="large" isAssembling={isBusy} />
          <View style={styles.heroText}>
            <Txt accessibilityRole="header" size={25} weight={700} tracking={-30} leading={1.1}>
              Cubitto
            </Txt>
            <Txt size={13.5} color="ink2">
              {connect.title}
            </Txt>
          </View>
          {onClose && <Key icon="close" label={common.close} onPress={onClose} />}
        </View>

        <Card style={styles.form}>
          <View style={styles.titled}>
            <FieldTitle>{connect.address}</FieldTitle>
            <View style={[styles.address, !isLarge && styles.inRow]}>
              <Segments<Protocol>
                label={connect.protocol}
                value={protocol}
                onChange={setProtocol}
                segments={[
                  { value: 'http', title: 'HTTP' },
                  { value: 'https', title: 'HTTPS' },
                ]}
                isMono
                style={!isLarge && styles.protocol}
              />
              <View style={!isLarge && styles.fill}>
                <Field
                  label={connect.host}
                  value={host}
                  onChangeText={changeHost}
                  placeholder={connect.hostPlaceholder}
                  keyboardType="url"
                  returnKeyType="next"
                  submitBehavior="submit"
                  onSubmitEditing={() => firstField.current?.focus()}
                />
              </View>
            </View>
            {problem && address?.protocol === 'http' && portOf(address) === null && (
              <Txt size={12.5} color="ink2">
                {connect.noPort}
              </Txt>
            )}
          </View>
        </Card>

        <Card style={styles.form}>
          <View style={styles.titled}>
            <FieldTitle>{connect.access}</FieldTitle>
            <Segments<Access>
              label={connect.accessLabel}
              value={access}
              onChange={setAccess}
              segments={[
                { value: 'password', title: connect.password },
                { value: 'apiKey', title: connect.apiKey },
              ]}
            />
          </View>
          {access === 'password' ? (
            <>
              <Field
                ref={firstField}
                title={connect.username}
                label={connect.username}
                value={username}
                onChangeText={setUsername}
                autoComplete="username"
                returnKeyType="next"
                submitBehavior="submit"
                onSubmitEditing={() => passwordField.current?.focus()}
              />
              <SecretField
                ref={passwordField}
                title={connect.passwordField}
                value={password}
                onChangeText={setPassword}
                placeholder={retype}
                autoComplete="current-password"
                onSubmitEditing={go}
              />
            </>
          ) : (
            <>
              <SecretField
                ref={firstField}
                title={connect.apiKey}
                value={apiKey}
                onChangeText={setApiKey}
                placeholder={retype ?? 'qbt_…'}
                onSubmitEditing={go}
              />
              <Txt size={12.5} color="ink2" leading={1.4}>
                {connect.apiKeyHint}
              </Txt>
            </>
          )}
        </Card>

        <View style={styles.notes}>
          <Note text={connect.keychain} />
          {protocol === 'http' && <Note text={connect.plainHttp} isWarning />}
        </View>
      </FormScroll>
      <Dock>
        {problem && (
          <Notice
            tone="error"
            title={problem.title}
            text={problem.text === '' ? undefined : problem.text}
            isAlert
          />
        )}
        <Key
          size="large"
          look="primary"
          title={isBusy ? connect.submitting : connect.submit}
          onPress={go}
          isBusy={isBusy}
        />
      </Dock>
    </KeyboardAvoidingView>
  );
}

type SecretProps = Omit<React.ComponentProps<typeof Field>, 'label' | 'children'> & {
  title: string;
};

function SecretField({ title, ...rest }: SecretProps) {
  const { connect } = useStrings();
  const [isShown, setIsShown] = useState(false);
  return (
    <Field title={title} label={title} secureTextEntry={!isShown} returnKeyType="go" {...rest}>
      <Key
        icon="eye"
        label={isShown ? connect.hidePassword : connect.showPassword}
        look={isShown ? 'download' : 'plain'}
        onPress={() => setIsShown(!isShown)}
      />
    </Field>
  );
}

function Note({ text, isWarning = false }: { text: string; isWarning?: boolean }) {
  const theme = useTheme();
  const { base } = theme.tones[isWarning ? 'stall' : 'download'];
  return (
    <View style={styles.note}>
      <View style={styles.noteDot}>
        <Dot color={base} />
      </View>
      <Txt size={12.5} color="ink2" leading={1.4} style={styles.fill}>
        {text}
      </Txt>
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  content: { paddingHorizontal: 16, paddingTop: 22, paddingBottom: 20, gap: 18 },
  hero: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  heroText: { flex: 1, gap: 2 },
  form: { padding: 13, gap: 12 },
  titled: { gap: 5 },
  address: { gap: 8 },
  inRow: { flexDirection: 'row' },
  protocol: { width: 126 },
  notes: { gap: 7, paddingHorizontal: 2 },
  note: { flexDirection: 'row', gap: 8 },
  noteDot: { paddingTop: 5 },
});
