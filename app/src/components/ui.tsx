import Ionicons from '@expo/vector-icons/Ionicons';
import { LinearGradient } from 'expo-linear-gradient';
import type { ComponentProps, ReactNode } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, TextInput, View, type StyleProp, type TextInputProps, type ViewStyle } from 'react-native';

export const colors = {
  brand: '#E8590C',
  brandDeep: '#D6246E',
  danger: '#E5484D',
  text: '#0F1419',
  muted: '#6B7280',
  faint: '#9CA3AF',
  line: '#ECECEC',
  bg: '#FFFFFF',
  soft: '#F5F5F5',
  live: '#FF2D55',
};

/** The app's own warm "story ring" gradient. */
export const RING: [string, string, string] = ['#FFB000', '#E8590C', '#D6246E'];

const HUES = ['#F97316', '#EC4899', '#8B5CF6', '#3B82F6', '#06B6D4', '#10B981', '#84CC16', '#EAB308', '#EF4444', '#6366F1', '#14B8A6', '#F43F5E'];

export type IconName = ComponentProps<typeof Ionicons>['name'];

export function Icon({ name, size = 24, color = colors.text }: { name: IconName | string; size?: number; color?: string }) {
  return <Ionicons name={name as IconName} size={size} color={color} />;
}

export function initials(name: string) {
  const parts = name.trim().split(/\s+/);
  return ((parts[0]?.[0] ?? '') + (parts.length > 1 ? (parts[parts.length - 1][0] ?? '') : '')).toUpperCase() || '?';
}

/**
 * A round avatar. `ring` draws the gradient ring used for people who are live.
 * Anonymous people get a mask icon, never initials.
 */
export function Avatar({
  name,
  hue = 0,
  size = 40,
  ring = false,
  anonymous = false,
  live = false,
}: {
  name: string;
  hue?: number;
  size?: number;
  ring?: boolean;
  anonymous?: boolean;
  live?: boolean;
}) {
  const inner = (
    <View
      style={{
        width: size,
        height: size,
        borderRadius: size / 2,
        backgroundColor: anonymous ? '#2D2D2D' : HUES[hue % HUES.length],
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      {anonymous ? <Icon name="eye-off" size={size * 0.42} color="#fff" /> : <Text style={{ color: '#fff', fontWeight: '700', fontSize: size * 0.38 }}>{initials(name)}</Text>}
    </View>
  );
  const pad = Math.max(2, size * 0.05);
  return (
    <View style={{ alignItems: 'center' }}>
      {ring ? (
        <LinearGradient colors={RING} start={{ x: 0, y: 1 }} end={{ x: 1, y: 0 }} style={{ padding: pad, borderRadius: size }}>
          <View style={{ padding: pad, backgroundColor: colors.bg, borderRadius: size }}>{inner}</View>
        </LinearGradient>
      ) : (
        inner
      )}
      {live ? (
        <View style={[st.liveTag, { marginTop: -10 }]}>
          <Text style={st.liveTagText}>LIVE</Text>
        </View>
      ) : null}
    </View>
  );
}

export function LivePill({ count }: { count?: number }) {
  return (
    <View style={st.row}>
      <View style={st.livePill}>
        <Text style={st.liveTagText}>LIVE</Text>
      </View>
      {count !== undefined ? (
        <View style={st.countPill}>
          <Icon name="eye" size={13} color="#fff" />
          <Text style={{ color: '#fff', fontSize: 12, fontWeight: '600' }}>{count}</Text>
        </View>
      ) : null}
    </View>
  );
}

export function Button({
  title,
  onPress,
  kind = 'primary',
  disabled,
  busy,
  icon,
  style,
  small,
}: {
  title: string;
  onPress: () => void;
  kind?: 'primary' | 'secondary' | 'danger' | 'ghost' | 'light';
  disabled?: boolean;
  busy?: boolean;
  icon?: IconName;
  style?: StyleProp<ViewStyle>;
  small?: boolean;
}) {
  const fg = kind === 'primary' || kind === 'danger' ? '#fff' : kind === 'light' ? '#fff' : colors.text;
  const body = (
    <View style={[st.btnInner, small && { paddingVertical: 8, paddingHorizontal: 14 }]}>
      {busy ? <ActivityIndicator color={fg} size="small" /> : icon ? <Icon name={icon} size={small ? 16 : 18} color={fg} /> : null}
      <Text style={[st.btnText, { color: fg }, small && { fontSize: 14 }]}>{title}</Text>
    </View>
  );
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      disabled={disabled || busy}
      style={({ pressed }) => [
        st.btn,
        kind === 'secondary' && st.btnSecondary,
        kind === 'danger' && { backgroundColor: colors.danger },
        kind === 'ghost' && { backgroundColor: 'transparent' },
        kind === 'light' && { backgroundColor: 'rgba(255,255,255,0.18)' },
        (pressed || disabled) && { opacity: 0.55 },
        style,
      ]}
    >
      {kind === 'primary' ? (
        <LinearGradient colors={[RING[1], RING[2]]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={{ borderRadius: 10 }}>
          {body}
        </LinearGradient>
      ) : (
        body
      )}
    </Pressable>
  );
}

export function IconButton({ name, onPress, color = colors.text, size = 26, label, badge, style }: { name: IconName; onPress: () => void; color?: string; size?: number; label: string; badge?: number; style?: StyleProp<ViewStyle> }) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress} hitSlop={10} style={({ pressed }) => [{ padding: 4, opacity: pressed ? 0.5 : 1 }, style]}>
      <Icon name={name} size={size} color={color} />
      {badge ? (
        <View style={st.badge}>
          <Text style={st.badgeText}>{badge > 9 ? '9+' : badge}</Text>
        </View>
      ) : null}
    </Pressable>
  );
}

export function Field(props: TextInputProps & { label: string }) {
  return (
    <View style={{ gap: 6 }}>
      <Text style={st.label}>{props.label}</Text>
      <TextInput placeholderTextColor={colors.faint} {...props} style={[st.input, props.style]} />
    </View>
  );
}

export function Chips<T extends string>({ value, options, onChange, dark }: { value: T; options: { value: T; label: string }[]; onChange: (v: T) => void; dark?: boolean }) {
  return (
    <View style={st.wrap}>
      {options.map((o) => {
        const on = o.value === value;
        return (
          <Pressable
            key={o.value}
            onPress={() => onChange(o.value)}
            style={[st.chip, dark && st.chipDark, on && (dark ? st.chipDarkOn : st.chipOn)]}
            accessibilityState={{ selected: on }}
          >
            <Text style={{ color: on ? (dark ? colors.text : '#fff') : dark ? '#fff' : colors.text, fontWeight: '600', fontSize: 13 }}>{o.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

export function Empty({ icon, title, body, children }: { icon: IconName; title: string; body?: string; children?: ReactNode }) {
  return (
    <View style={{ alignItems: 'center', paddingVertical: 40, paddingHorizontal: 24, gap: 10 }}>
      <View style={st.emptyIcon}>
        <Icon name={icon} size={34} color={colors.text} />
      </View>
      <Text style={[st.h2, { textAlign: 'center' }]}>{title}</Text>
      {body ? <Text style={[st.muted, { textAlign: 'center', fontSize: 14 }]}>{body}</Text> : null}
      {children}
    </View>
  );
}

export function timeAgo(iso: string) {
  const s = Math.max(0, (Date.now() - new Date(iso).getTime()) / 1000);
  if (s < 60) return 'now';
  if (s < 3600) return `${Math.floor(s / 60)}m`;
  if (s < 86400) return `${Math.floor(s / 3600)}h`;
  return `${Math.floor(s / 86400)}d`;
}

export function duration(sec: number) {
  const m = Math.floor(sec / 60);
  if (m < 1) return `${sec}s`;
  if (m < 60) return `${m} min`;
  return `${Math.floor(m / 60)}h ${m % 60}m`;
}

export const st = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  pad: { padding: 16, gap: 12 },
  h1: { fontSize: 24, fontWeight: '800', color: colors.text },
  h2: { fontSize: 17, fontWeight: '700', color: colors.text },
  body: { fontSize: 15, color: colors.text },
  bold: { fontWeight: '700' },
  muted: { fontSize: 13, color: colors.muted },
  error: { color: colors.danger, fontSize: 14 },
  label: { fontSize: 13, color: colors.muted, fontWeight: '600' },
  input: { borderWidth: 1, borderColor: colors.line, backgroundColor: colors.soft, borderRadius: 10, padding: 12, fontSize: 16, color: colors.text },
  row: { flexDirection: 'row', gap: 8, alignItems: 'center' },
  wrap: { flexDirection: 'row', gap: 8, flexWrap: 'wrap', alignItems: 'center' },
  between: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  chip: { paddingVertical: 8, paddingHorizontal: 14, borderRadius: 999, backgroundColor: colors.soft },
  chipOn: { backgroundColor: colors.text },
  chipDark: { backgroundColor: 'rgba(255,255,255,0.16)' },
  chipDarkOn: { backgroundColor: '#fff' },
  btn: { borderRadius: 10, backgroundColor: colors.soft, overflow: 'hidden' },
  btnInner: { flexDirection: 'row', gap: 8, alignItems: 'center', justifyContent: 'center', paddingVertical: 13, paddingHorizontal: 18 },
  btnSecondary: { backgroundColor: colors.soft },
  btnText: { fontWeight: '700', fontSize: 15 },
  liveTag: { backgroundColor: colors.live, borderRadius: 4, paddingHorizontal: 5, paddingVertical: 1, borderWidth: 2, borderColor: '#fff' },
  liveTagText: { color: '#fff', fontWeight: '800', fontSize: 10, letterSpacing: 0.5 },
  livePill: { backgroundColor: colors.live, borderRadius: 4, paddingHorizontal: 7, paddingVertical: 3 },
  countPill: { flexDirection: 'row', gap: 4, alignItems: 'center', backgroundColor: 'rgba(0,0,0,0.45)', borderRadius: 4, paddingHorizontal: 7, paddingVertical: 3 },
  badge: { position: 'absolute', top: -2, right: -4, minWidth: 18, height: 18, borderRadius: 9, backgroundColor: colors.live, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 4, borderWidth: 2, borderColor: '#fff' },
  badgeText: { color: '#fff', fontSize: 10, fontWeight: '800' },
  emptyIcon: { width: 76, height: 76, borderRadius: 38, borderWidth: 2, borderColor: colors.text, alignItems: 'center', justifyContent: 'center' },
  divider: { height: StyleSheet.hairlineWidth, backgroundColor: colors.line },
});
