import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Image } from 'expo-image';
import { Gradient, Icon, Txt, styles } from './Ui';
import { COLORS } from '../theme/colors';
import { dateKey, localDate, shortDate } from '../utils/format';
import { forecastDate, periodLabel, scheduleDateLabel, scheduleLabel } from '../utils/forecast';

const clock = require('../../assets/figma/schedule-clock.svg');
const dateIcon = require('../../assets/figma/schedule-date.svg');
const previous = require('../../assets/figma/schedule-previous-month.svg');
const next = require('../../assets/figma/schedule-next-month.svg');
const weekdays = ['Min', 'Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab'];
const corners = { borderTopLeftRadius: 24, borderTopRightRadius: 12, borderBottomLeftRadius: 12, borderBottomRightRadius: 24 };

function MonthButton({ forward, target, onPress }) {
  return <Pressable accessibilityRole="button" disabled={!target}
    accessibilityLabel={forward ? 'Bulan berikutnya' : 'Bulan sebelumnya'}
    accessibilityState={{ disabled: !target }} onPress={() => onPress(target)}
    style={[local.monthButton, !target && local.disabled]}>
    <Image source={forward ? next : previous} style={{ width: 16, height: 16 }} contentFit="contain" />
  </Pressable>;
}

export function VisitSchedule({ date, period, availableDates, draft, onSelect, onToggleCalendar }) {
  const inCalendar = Boolean(draft);
  const activeDate = draft || date;
  const quickDates = [null, forecastDate(1), forecastDate(2)];
  const badge = inCalendar ? `${availableDates.length} Hari` : date ? 'Prakiraan' : null;
  const activeLabel = inCalendar
    ? scheduleDateLabel(draft)
    : `${scheduleLabel(date)} · ${scheduleDateLabel(date || forecastDate(), Boolean(date))}` +
      (date && period !== 'all' ? ` · ${periodLabel(period)}` : '');

  return <View style={[local.panel, local.schedule]}>
    <View style={styles.between}>
      <Txt kind="subheading" size={16}>Pilih Jadwal</Txt>
      {badge ? <View style={local.badge}><Txt kind="mono" size={12} color={COLORS.blue}>{badge}</Txt></View> : null}
    </View>
    <View style={local.quickDates}>
      {quickDates.map((value, index) => {
        const selected = !inCalendar && date === value;
        const disabled = value !== null && !availableDates.includes(value);
        return <Pressable key={value || 'now'} onPress={() => onSelect(value)} disabled={disabled}
          accessibilityRole="button" accessibilityState={{ selected, disabled }}
          style={[local.quickButton, selected && local.selected, disabled && local.disabled]}>
          <Txt kind="strong" size={12} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8}
            color={selected ? COLORS.chip : COLORS.ink}>{['Sekarang', 'Besok', 'Lusa'][index]}</Txt>
        </Pressable>;
      })}
      <Pressable accessibilityRole="button" accessibilityState={{ expanded: inCalendar, disabled: !availableDates.length }}
        disabled={!availableDates.length} onPress={onToggleCalendar}
        style={[local.quickButton, local.calendarButton, (inCalendar || date && !quickDates.includes(date)) && local.selected,
          !availableDates.length && local.disabled]}>
        <Icon name="calendar-outline" size={12} color={inCalendar || date && !quickDates.includes(date) ? COLORS.chip : COLORS.blue} />
        <Txt kind="strong" size={12} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8} style={{ flexShrink: 1 }}
          color={inCalendar || date && !quickDates.includes(date) ? COLORS.chip : COLORS.ink}>Pilih Tanggal</Txt>
      </Pressable>
    </View>
    <View style={[local.activeDate, activeDate && local.plannedDate]}>
      <Image source={activeDate ? dateIcon : clock} style={{ width: 14, height: 14 }} contentFit="contain" />
      <Txt kind="strong" size={12} style={{ flexShrink: 1 }}>Aktif: {activeLabel}</Txt>
    </View>
  </View>;
}

export function VisitCalendar({ dates, selected, onSelect, onApply }) {
  const [month, setMonth] = useState(() => selected.slice(0, 7));
  const first = localDate(month + '-01');
  const offset = first.getDay();
  const days = new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate();
  const months = [...new Set(dates.map(date => date.slice(0, 7)))];
  const monthIndex = months.indexOf(month);
  const today = forecastDate();
  const rangeStart = dates[0];
  const rangeEnd = dates.at(-1);

  return <View style={[local.panel, local.calendar]}>
    <View style={styles.between}>
      <MonthButton target={months[monthIndex - 1]} onPress={setMonth} />
      <View style={local.monthTitle}>
        <Txt kind="subheading" size={16} style={{ textAlign: 'center' }}>{first.toLocaleDateString('id-ID', { month: 'long', year: 'numeric' })}</Txt>
        <Txt kind="strong" size={12} color={COLORS.blue} style={{ textAlign: 'center' }}>
          Rentang {dates.length} hari prakiraan: {rangeStart.slice(0, 7) === rangeEnd.slice(0, 7) ? Number(rangeStart.slice(-2)) : shortDate(rangeStart)}–{shortDate(rangeEnd)}
        </Txt>
      </View>
      <MonthButton forward target={months[monthIndex + 1]} onPress={setMonth} />
    </View>
    <View style={local.grid}>
      {weekdays.map(day => <View key={day} style={local.column}>
        <Txt kind="strong" size={12} color={COLORS.navy}>{day}</Txt>
      </View>)}
    </View>
    <View style={[local.grid, { rowGap: 4 }]}>
      {Array.from({ length: offset + days }, (_, index) => {
        if (index < offset) return <View key={index} style={local.column} />;
        const day = index - offset + 1;
        const value = dateKey(new Date(first.getFullYear(), first.getMonth(), day, 12));
        const enabled = dates.includes(value);
        const picked = selected === value;
        return <View key={value} style={local.column}>
          <Pressable accessibilityRole="button" accessibilityLabel={scheduleDateLabel(value)}
            accessibilityState={{ disabled: !enabled, selected: picked }} disabled={!enabled} onPress={() => onSelect(value)}
            style={[local.day, enabled && local.available, value === today && local.today, picked && local.selected]}>
            <Txt kind="mono" size={12} color={picked ? COLORS.chip : enabled ? COLORS.ink : COLORS.faint}>{day}</Txt>
          </Pressable>
        </View>;
      })}
    </View>
    <View style={[styles.between, local.footer]}>
      <View style={[styles.row, { gap: 8 }]}>
        <View style={[styles.row, { gap: 4 }]}><View style={local.todayDot} /><Txt kind="strong" size={12} color={COLORS.navy}>Hari ini</Txt></View>
        <View style={[styles.row, { gap: 4 }]}><View style={[local.todayDot, local.selected]} /><Txt kind="strong" size={12} color={COLORS.navy}>Dipilih</Txt></View>
      </View>
      <Pressable accessibilityRole="button" onPress={onApply}>
        <Gradient style={local.apply}><Txt kind="strong" size={12} color={COLORS.chip}>Terapkan</Txt></Gradient>
      </Pressable>
    </View>
  </View>;
}

const local = StyleSheet.create({
  panel: { ...corners, borderWidth: 1, padding: 12, backgroundColor: COLORS.panel },
  schedule: { gap: 8, borderColor: '#BFC8C9' },
  calendar: { gap: 12, borderColor: '#35586A59' },
  badge: { borderWidth: 1, borderColor: '#35586A33', borderRadius: 99, paddingHorizontal: 8, paddingVertical: 2, backgroundColor: '#35586A1A' },
  quickDates: { flexDirection: 'row', gap: 4 },
  quickButton: {
    flex: 1, minWidth: 0, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: '#BFC8C9',
    backgroundColor: COLORS.chip, borderRadius: 99, paddingHorizontal: 4, paddingVertical: 5,
  },
  calendarButton: { flex: 1.6, flexDirection: 'row', gap: 4 },
  activeDate: { flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: COLORS.background, borderWidth: 1, borderColor: '#BFC8C9', borderRadius: 16, paddingHorizontal: 8, paddingVertical: 4 },
  plannedDate: { backgroundColor: '#D6E3E6', borderColor: COLORS.faint },
  selected: { borderColor: COLORS.ink, backgroundColor: COLORS.ink },
  disabled: { opacity: 0.55 },
  monthTitle: { flex: 1, alignItems: 'center' },
  monthButton: { width: 32, height: 32, borderWidth: 1, borderColor: '#BFC8C9', backgroundColor: COLORS.chip, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
  grid: { flexDirection: 'row', flexWrap: 'wrap' },
  column: { width: '14.285%', paddingHorizontal: 2, alignItems: 'center' },
  day: { alignSelf: 'stretch', height: 36, borderWidth: 1, borderColor: 'transparent', borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
  available: { borderColor: COLORS.faint, backgroundColor: COLORS.chip },
  today: { borderColor: COLORS.blue, borderWidth: 2 },
  footer: { borderTopWidth: 1, borderColor: '#BFC8C9', paddingTop: 8 },
  todayDot: { width: 10, height: 10, borderWidth: 2, borderColor: COLORS.blue, borderRadius: 5 },
  apply: { paddingHorizontal: 16, paddingVertical: 4, borderRadius: 99 },
});
