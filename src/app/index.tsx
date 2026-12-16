import AsyncStorage from '@react-native-async-storage/async-storage';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Alert,
  AppState,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';

/* ------------------------------------------------------------------ */
/* TEMA                                                                */
/* ------------------------------------------------------------------ */
const colors = {
  bg: '#FFFAFA', // rosa quase branco
  surface: '#FFFFFF',
  blush: '#FFF1F1', // rosa bem fraquinho
  blushStrong: '#FBE4E5',
  border: '#F6E6E6',
  rose: '#D4979F', // destaque principal (suave)
  roseDark: '#A9656F',
  text: '#4A363A',
  muted: '#9A8482',
  faint: '#BFAEAC',
  success: '#7FB69A',
  successBg: '#EAF6EF',
};

const shadow = (opacity = 0.06, radius = 14, y = 6) => ({
  shadowColor: '#C98B94',
  shadowOffset: { width: 0, height: y },
  shadowOpacity: opacity,
  shadowRadius: radius,
  elevation: 3,
});

/* ------------------------------------------------------------------ */
/* DADOS                                                               */
/* ------------------------------------------------------------------ */
type Service = { id: string; name: string; price: number; duration: number; emoji: string };
type Appointment = {
  id: string;
  date: string;
  time: string;
  client: string;
  serviceId: string;
  price: number; // valor combinado na hora do agendamento
  done: boolean;
};
type NewAppointmentData = { client: string; time: string; serviceId: string };
type ServiceLookup = (id: string) => Service | undefined;

// Valores iniciais — a profissional pode alterar na aba "Serviços".
const DEFAULT_SERVICES: Service[] = [
  { id: 's1', name: 'Cílios', price: 150, duration: 120, emoji: '👁️' },
  { id: 's2', name: 'Sobrancelha', price: 40, duration: 40, emoji: '🌿' },
  { id: 's3', name: 'Maquiagem', price: 120, duration: 90, emoji: '💄' },
];

const WEEKDAYS = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];
const MONTHS = [
  'janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho',
  'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro',
];

const pad = (n: number) => String(n).padStart(2, '0');
const toKey = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const money = (v: number) => `R$ ${Number.isInteger(v) ? v : v.toFixed(2).replace('.', ',')}`;

const greeting = () => {
  const h = new Date().getHours();
  if (h < 12) return 'Bom dia';
  if (h < 18) return 'Boa tarde';
  return 'Boa noite';
};

const monthKeyOf = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}`;

/* Armazenamento no celular. Guarda o mês junto: quando o mês vira,
   os agendamentos são apagados (os valores dos serviços ficam). */
const STORAGE_KEY = 'lihara-lash:v1';
type SavedData = { month: string; appointments: Appointment[]; services: Service[] };

/* ------------------------------------------------------------------ */
/* APP                                                                 */
/* ------------------------------------------------------------------ */
export default function App() {
  const [tab, setTab] = useState('agenda');
  const [appointments, setAppointments] = useState<Appointment[]>([]);
  const [services, setServices] = useState<Service[]>(DEFAULT_SERVICES);
  const [today, setToday] = useState(toKey(new Date()));
  const [selectedDate, setSelectedDate] = useState(toKey(new Date()));
  const [loaded, setLoaded] = useState(false);
  const monthRef = useRef(monthKeyOf(new Date()));

  // Carrega os dados salvos. Se o mês mudou, os agendamentos são apagados.
  useEffect(() => {
    (async () => {
      try {
        const raw = await AsyncStorage.getItem(STORAGE_KEY);
        if (raw) {
          const saved: SavedData = JSON.parse(raw);
          if (saved.services?.length) setServices(saved.services);
          if (saved.month === monthRef.current) setAppointments(saved.appointments ?? []);
        }
      } catch {}
      setLoaded(true);
    })();
  }, []);

  // Salva sempre que algo mudar.
  useEffect(() => {
    if (!loaded) return;
    const data: SavedData = { month: monthRef.current, appointments, services };
    AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(data)).catch(() => {});
  }, [loaded, appointments, services]);

  // App aberto em segundo plano na virada do mês: apaga ao voltar.
  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => {
      if (state !== 'active') return;
      const now = new Date();
      setToday(toKey(now));
      const month = monthKeyOf(now);
      if (month !== monthRef.current) {
        monthRef.current = month;
        setAppointments([]);
        setSelectedDate(toKey(now));
      }
    });
    return () => sub.remove();
  }, []);
  const [modalVisible, setModalVisible] = useState(false);

  const days = useMemo(() => {
    const base = new Date();
    return Array.from({ length: 14 }, (_, i) => {
      const d = new Date(base.getFullYear(), base.getMonth(), base.getDate() + i);
      return { key: toKey(d), weekday: WEEKDAYS[d.getDay()], number: d.getDate(), date: d };
    });
  }, [today]);

  const selectedDay = days.find((d) => d.key === selectedDate) || days[0];
  const isToday = selectedDate === today;

  const dayAppointments = useMemo(
    () =>
      appointments
        .filter((a) => a.date === selectedDate)
        .sort((a, b) => a.time.localeCompare(b.time)),
    [appointments, selectedDate]
  );

  const serviceOf: ServiceLookup = (id) => services.find((s) => s.id === id);

  const doneCount = dayAppointments.filter((a) => a.done).length;
  const expected = dayAppointments.reduce((sum, a) => sum + a.price, 0);

  const addAppointment = (data: NewAppointmentData) => {
    const price = services.find((sv) => sv.id === data.serviceId)?.price ?? 0;
    setAppointments((prev) => [
      ...prev,
      { id: String(Date.now()), date: selectedDate, done: false, price, ...data },
    ]);
  };

  const changePrice = (id: string, price: number) =>
    setServices((prev) => prev.map((sv) => (sv.id === id ? { ...sv, price } : sv)));

  const toggleDone = (id: string) =>
    setAppointments((prev) => prev.map((a) => (a.id === id ? { ...a, done: !a.done } : a)));

  const removeAppointment = (id: string) =>
    Alert.alert('Remover agendamento', 'Deseja realmente remover este atendimento?', [
      { text: 'Cancelar', style: 'cancel' },
      {
        text: 'Remover',
        style: 'destructive',
        onPress: () => setAppointments((prev) => prev.filter((a) => a.id !== id)),
      },
    ]);

  if (!loaded) return null;

  return (
    <View style={styles.container}>
      <StatusBar barStyle="dark-content" />

      {/* CABEÇALHO */}
      <View style={styles.header}>
        <View>
          <Text style={styles.logo}>Lihara lash</Text>
          <Text style={styles.subtitle}>Cílios · Sobrancelha · Maquiagem</Text>
        </View>
        <TouchableOpacity style={styles.profileBadge} activeOpacity={0.7}>
          <Text style={styles.profile}>♡</Text>
        </TouchableOpacity>
      </View>

      {/* CONTEÚDO */}
      {tab === 'agenda' && (
        <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.scrollContent}>
          <View style={styles.welcome}>
            <Text style={styles.greeting}>{greeting()}, profissional! ✨</Text>
            <Text style={styles.description}>
              {WEEKDAYS[selectedDay.date.getDay()]}, {selectedDay.number} de{' '}
              {MONTHS[selectedDay.date.getMonth()]}
            </Text>
          </View>

          {/* RESUMO */}
          <View style={styles.statsRow}>
            <StatCard label="Atendimentos" value={String(dayAppointments.length)} />
            <StatCard label="Concluídos" value={`${doneCount}/${dayAppointments.length}`} />
            <StatCard label="Previsto" value={money(expected)} wide />
          </View>

          {/* DIAS */}
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.daysContent}
            style={styles.daysScroll}
          >
            {days.map((d) => {
              const active = d.key === selectedDate;
              const hasItems = appointments.some((a) => a.date === d.key);
              return (
                <TouchableOpacity
                  key={d.key}
                  activeOpacity={0.8}
                  onPress={() => setSelectedDate(d.key)}
                  style={[styles.dayPill, active && styles.dayPillActive]}
                >
                  <Text style={[styles.dayWeekday, active && styles.dayTextActive]}>{d.weekday}</Text>
                  <Text style={[styles.dayNumber, active && styles.dayTextActive]}>{d.number}</Text>
                  <View
                    style={[
                      styles.dayDot,
                      hasItems && { backgroundColor: active ? '#FFFFFF' : colors.rose },
                    ]}
                  />
                </TouchableOpacity>
              );
            })}
          </ScrollView>

          {/* BOTÃO NOVO AGENDAMENTO */}
          <TouchableOpacity
            style={styles.addButton}
            activeOpacity={0.85}
            onPress={() => setModalVisible(true)}
          >
            <Text style={styles.addButtonText}>+ Novo agendamento</Text>
          </TouchableOpacity>

          {/* LISTA */}
          <View style={styles.section}>
            <View style={styles.sectionHeader}>
              <Text style={styles.sectionTitle}>Atendimentos</Text>
              <Text style={styles.sectionBadge}>{isToday ? 'Hoje' : `${selectedDay.number}/${pad(selectedDay.date.getMonth() + 1)}`}</Text>
            </View>

            {dayAppointments.length === 0 ? (
              <View style={styles.emptyCard}>
                <View style={styles.emptyIconWrapper}>
                  <Text style={styles.emptyIcon}>♡</Text>
                </View>
                <Text style={styles.emptyTitle}>Sua agenda está livre</Text>
                <Text style={styles.emptyDescription}>
                  Toque em "+ Novo agendamento" acima para adicionar seu primeiro cliente.
                </Text>
              </View>
            ) : (
              dayAppointments.map((a) => (
                <AppointmentCard
                  key={a.id}
                  appointment={a}
                  service={serviceOf(a.serviceId)}
                  onToggle={() => toggleDone(a.id)}
                  onRemove={() => removeAppointment(a.id)}
                />
              ))
            )}
            {dayAppointments.length > 0 && (
              <Text style={styles.hint}>Toque no círculo para concluir · ✕ para remover</Text>
            )}
          </View>
        </ScrollView>
      )}

      {tab === 'clientes' && <ClientsScreen appointments={appointments} />}
      {tab === 'servicos' && <ServicesScreen services={services} onChangePrice={changePrice} />}

      {/* NAVEGAÇÃO INFERIOR */}
      <View style={styles.navigation}>
        <NavButton icon="⌂" label="Agenda" active={tab === 'agenda'} onPress={() => setTab('agenda')} />
        <NavButton icon="♙" label="Clientes" active={tab === 'clientes'} onPress={() => setTab('clientes')} />
        <NavButton icon="✧" label="Serviços" active={tab === 'servicos'} onPress={() => setTab('servicos')} />
      </View>

      <NewAppointmentModal
        visible={modalVisible}
        services={services}
        onClose={() => setModalVisible(false)}
        onSave={(data) => {
          addAppointment(data);
          setModalVisible(false);
        }}
        dayLabel={`${selectedDay.number} de ${MONTHS[selectedDay.date.getMonth()]}`}
      />
    </View>
  );
}

/* ------------------------------------------------------------------ */
/* COMPONENTES                                                         */
/* ------------------------------------------------------------------ */
function StatCard({ label, value, wide }: { label: string; value: string; wide?: boolean }) {
  return (
    <View style={[styles.statCard, wide && { flex: 1.3 }]}>
      <Text style={styles.statValue} numberOfLines={1} adjustsFontSizeToFit>
        {value}
      </Text>
      <Text style={styles.statLabel}>{label}</Text>
    </View>
  );
}

function AppointmentCard({
  appointment,
  service,
  onToggle,
  onRemove,
}: {
  appointment: Appointment;
  service?: Service;
  onToggle: () => void;
  onRemove: () => void;
}) {
  const { time, client, done } = appointment;
  return (
    <View style={[styles.appointment, done && styles.appointmentDone]}>
      <View style={styles.timeBox}>
        <Text style={styles.timeText}>{time}</Text>
        <Text style={styles.durationText}>{service?.duration} min</Text>
      </View>

      <View style={styles.timeLine} />

      <View style={{ flex: 1 }}>
        <Text style={[styles.clientName, done && styles.strike]} numberOfLines={1}>
          {client}
        </Text>
        <Text style={styles.serviceName} numberOfLines={1}>
          {service?.emoji} {service?.name} · {money(appointment.price)}
        </Text>
      </View>

      <TouchableOpacity
        onPress={onToggle}
        activeOpacity={0.7}
        style={[styles.check, done && styles.checkDone]}
        hitSlop={8}
      >
        <Text style={[styles.checkText, done && { color: '#FFFFFF' }]}>{done ? '✓' : ''}</Text>
      </TouchableOpacity>

      <TouchableOpacity onPress={onRemove} hitSlop={10} style={styles.remove}>
        <Text style={styles.removeText}>✕</Text>
      </TouchableOpacity>
    </View>
  );
}

function NavButton({
  icon,
  label,
  active,
  onPress,
}: {
  icon: string;
  label: string;
  active: boolean;
  onPress: () => void;
}) {
  return (
    <TouchableOpacity style={styles.navButton} activeOpacity={0.7} onPress={onPress}>
      <Text style={active ? styles.navIconActive : styles.navIcon}>{icon}</Text>
      <Text style={active ? styles.navLabelActive : styles.navLabel}>{label}</Text>
      {active && <View style={styles.activeIndicator} />}
    </TouchableOpacity>
  );
}

function ClientsScreen({ appointments }: { appointments: Appointment[] }) {
  const clients = useMemo(() => {
    const map: Record<string, { name: string; visits: number; spent: number }> = {};
    appointments.forEach((a) => {
      const key = a.client.trim().toLowerCase();
      if (!map[key]) map[key] = { name: a.client.trim(), visits: 0, spent: 0 };
      map[key].visits += 1;
      map[key].spent += a.price;
    });
    return Object.values(map).sort((a, b) => a.name.localeCompare(b.name));
  }, [appointments]);

  return (
    <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.scrollContent}>
      <View style={styles.welcome}>
        <Text style={styles.greeting}>Clientes</Text>
        <Text style={styles.description}>
          {clients.length} {clients.length === 1 ? 'cliente cadastrada' : 'clientes cadastradas'}
        </Text>
      </View>

      <View style={[styles.section, { marginTop: 22 }]}>
        {clients.length === 0 ? (
          <View style={styles.emptyCard}>
            <View style={styles.emptyIconWrapper}>
              <Text style={styles.emptyIcon}>♙</Text>
            </View>
            <Text style={styles.emptyTitle}>Nenhuma cliente ainda</Text>
            <Text style={styles.emptyDescription}>
              As clientes aparecem aqui automaticamente quando você cria agendamentos.
            </Text>
          </View>
        ) : (
          clients.map((c) => (
            <View key={c.name} style={styles.listItem}>
              <View style={styles.avatar}>
                <Text style={styles.avatarText}>{c.name.charAt(0).toUpperCase()}</Text>
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.clientName}>{c.name}</Text>
                <Text style={styles.serviceName}>
                  {c.visits} {c.visits === 1 ? 'atendimento' : 'atendimentos'}
                </Text>
              </View>
              <Text style={styles.price}>{money(c.spent)}</Text>
            </View>
          ))
        )}
      </View>
    </ScrollView>
  );
}

function ServicesScreen({
  services,
  onChangePrice,
}: {
  services: Service[];
  onChangePrice: (id: string, price: number) => void;
}) {
  const [editing, setEditing] = useState<Service | null>(null);
  const [text, setText] = useState('');

  const open = (sv: Service) => {
    setEditing(sv);
    setText(String(sv.price).replace('.', ','));
  };

  const close = () => setEditing(null);

  const save = () => {
    if (!editing) return;
    const value = parseFloat(text.replace(',', '.'));
    if (isNaN(value) || value < 0) {
      return Alert.alert('Ops', 'Informe um valor válido (ex: 120 ou 99,90).');
    }
    onChangePrice(editing.id, Math.round(value * 100) / 100);
    close();
  };

  return (
    <>
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.scrollContent}>
        <View style={styles.welcome}>
          <Text style={styles.greeting}>Serviços</Text>
          <Text style={styles.description}>Toque em um serviço para definir o seu valor</Text>
        </View>

        <View style={[styles.section, { marginTop: 22 }]}>
          {services.map((sv) => (
            <TouchableOpacity key={sv.id} activeOpacity={0.8} onPress={() => open(sv)} style={styles.listItem}>
              <View style={styles.avatar}>
                <Text style={{ fontSize: 20 }}>{sv.emoji}</Text>
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.clientName}>{sv.name}</Text>
                <Text style={styles.serviceName}>{sv.duration} min</Text>
              </View>
              <View style={{ alignItems: 'flex-end' }}>
                <Text style={styles.price}>{money(sv.price)}</Text>
                <Text style={styles.editLink}>Editar valor</Text>
              </View>
            </TouchableOpacity>
          ))}
        </View>
      </ScrollView>

      <Modal visible={editing !== null} transparent animationType="slide" onRequestClose={close}>
        <KeyboardAvoidingView
          style={styles.modalWrapper}
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        >
          <Pressable style={styles.overlay} onPress={close} />
          <View style={styles.sheet}>
            <View style={styles.sheetHandle} />
            <Text style={styles.sheetTitle}>Valor de {editing?.name}</Text>
            <Text style={styles.sheetSubtitle}>
              Novos agendamentos usarão este valor. Os já feitos não mudam.
            </Text>

            <Text style={styles.label}>Valor (R$)</Text>
            <TextInput
              style={styles.input}
              placeholder="0,00"
              placeholderTextColor={colors.faint}
              value={text}
              onChangeText={(t) => setText(t.replace(/[^0-9.,]/g, ''))}
              keyboardType="decimal-pad"
              autoFocus
            />

            <TouchableOpacity style={[styles.addButton, styles.saveButton]} activeOpacity={0.85} onPress={save}>
              <Text style={styles.addButtonText}>Salvar valor</Text>
            </TouchableOpacity>
            <TouchableOpacity style={styles.cancelButton} onPress={close}>
              <Text style={styles.cancelText}>Cancelar</Text>
            </TouchableOpacity>
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </>
  );
}

function NewAppointmentModal({
  services,
  visible,
  onClose,
  onSave,
  dayLabel,
}: {
  services: Service[];
  visible: boolean;
  onClose: () => void;
  onSave: (data: NewAppointmentData) => void;
  dayLabel: string;
}) {
  const [client, setClient] = useState('');
  const [time, setTime] = useState('');
  const [serviceId, setServiceId] = useState<string | null>(null);

  const reset = () => {
    setClient('');
    setTime('');
    setServiceId(null);
  };

  const close = () => {
    reset();
    onClose();
  };

  const onChangeTime = (text: string) => {
    const digits = text.replace(/\D/g, '').slice(0, 4);
    setTime(digits.length > 2 ? `${digits.slice(0, 2)}:${digits.slice(2)}` : digits);
  };

  const save = () => {
    const [h, m] = time.split(':').map(Number);
    if (!client.trim()) return Alert.alert('Ops', 'Informe o nome da cliente.');
    if (!serviceId) return Alert.alert('Ops', 'Escolha um serviço.');
    if (time.length !== 5 || h > 23 || m > 59) return Alert.alert('Ops', 'Informe um horário válido (ex: 14:30).');
    onSave({ client: client.trim(), time, serviceId });
    reset();
  };

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={close}>
      <KeyboardAvoidingView
        style={styles.modalWrapper}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <Pressable style={styles.overlay} onPress={close} />
        <View style={styles.sheet}>
          <View style={styles.sheetHandle} />
          <Text style={styles.sheetTitle}>Novo agendamento</Text>
          <Text style={styles.sheetSubtitle}>Para {dayLabel}</Text>

          <Text style={styles.label}>Cliente</Text>
          <TextInput
            style={styles.input}
            placeholder="Nome da cliente"
            placeholderTextColor={colors.faint}
            value={client}
            onChangeText={setClient}
            autoCapitalize="words"
          />

          <Text style={styles.label}>Horário</Text>
          <TextInput
            style={styles.input}
            placeholder="00:00"
            placeholderTextColor={colors.faint}
            value={time}
            onChangeText={onChangeTime}
            keyboardType="number-pad"
            maxLength={5}
          />

          <Text style={styles.label}>Serviço</Text>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={{ paddingRight: 8 }}
            keyboardShouldPersistTaps="handled"
          >
            {services.map((s) => {
              const active = s.id === serviceId;
              return (
                <TouchableOpacity
                  key={s.id}
                  activeOpacity={0.8}
                  onPress={() => setServiceId(s.id)}
                  style={[styles.chip, active && styles.chipActive]}
                >
                  <Text style={[styles.chipText, active && styles.chipTextActive]}>
                    {s.emoji} {s.name} · {money(s.price)}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </ScrollView>

          <TouchableOpacity style={[styles.addButton, styles.saveButton]} activeOpacity={0.85} onPress={save}>
            <Text style={styles.addButtonText}>Salvar agendamento</Text>
          </TouchableOpacity>
          <TouchableOpacity style={styles.cancelButton} onPress={close}>
            <Text style={styles.cancelText}>Cancelar</Text>
          </TouchableOpacity>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

/* ------------------------------------------------------------------ */
/* ESTILOS                                                             */
/* ------------------------------------------------------------------ */
const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.bg,
    paddingTop: Platform.OS === 'android' ? 45 : 60,
  },
  scrollContent: { paddingBottom: 30 },

  /* CABEÇALHO */
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 24,
    paddingBottom: 4,
  },
  logo: { fontSize: 26, fontWeight: '800', color: colors.roseDark, letterSpacing: -0.5 },
  subtitle: { fontSize: 13, color: colors.muted, marginTop: 2, letterSpacing: 0.3 },
  profileBadge: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: colors.surface,
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: colors.border,
    ...shadow(0.08, 8, 4),
  },
  profile: { fontSize: 22, color: colors.rose },

  /* SAUDAÇÃO */
  welcome: { marginTop: 24, paddingHorizontal: 24 },
  greeting: { fontSize: 24, fontWeight: '700', color: colors.text, letterSpacing: -0.3 },
  description: { fontSize: 15, color: colors.muted, marginTop: 6, lineHeight: 21 },

  /* RESUMO */
  statsRow: { flexDirection: 'row', paddingHorizontal: 24, marginTop: 20, gap: 10 },
  statCard: {
    flex: 1,
    backgroundColor: colors.surface,
    borderRadius: 18,
    paddingVertical: 14,
    paddingHorizontal: 12,
    borderWidth: 1,
    borderColor: colors.border,
    ...shadow(0.05, 10, 4),
  },
  statValue: { fontSize: 19, fontWeight: '800', color: colors.roseDark },
  statLabel: { fontSize: 11.5, color: colors.muted, marginTop: 4, fontWeight: '500' },

  /* DIAS */
  daysScroll: { marginTop: 22 },
  daysContent: { paddingHorizontal: 24, gap: 10 },
  dayPill: {
    width: 54,
    paddingVertical: 12,
    borderRadius: 18,
    alignItems: 'center',
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  dayPillActive: {
    backgroundColor: colors.rose,
    borderColor: colors.rose,
    ...shadow(0.25, 10, 5),
  },
  dayWeekday: { fontSize: 11.5, color: colors.muted, fontWeight: '600' },
  dayNumber: { fontSize: 18, fontWeight: '800', color: colors.text, marginTop: 4 },
  dayTextActive: { color: '#FFFFFF' },
  dayDot: { width: 5, height: 5, borderRadius: 2.5, marginTop: 6, backgroundColor: 'transparent' },

  /* BOTÃO PRINCIPAL */
  addButton: {
    backgroundColor: colors.rose,
    marginHorizontal: 24,
    marginTop: 22,
    paddingVertical: 17,
    borderRadius: 16,
    alignItems: 'center',
    ...shadow(0.28, 12, 8),
  },
  addButtonText: { color: '#FFFFFF', fontSize: 16, fontWeight: '700', letterSpacing: 0.4 },

  /* SEÇÃO */
  section: { marginTop: 30, paddingHorizontal: 24 },
  sectionHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 14,
  },
  sectionTitle: { fontSize: 18, fontWeight: '700', color: colors.text },
  sectionBadge: {
    fontSize: 12,
    fontWeight: '600',
    color: colors.roseDark,
    backgroundColor: colors.blushStrong,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 12,
    overflow: 'hidden',
  },
  hint: { textAlign: 'center', fontSize: 12, color: colors.faint, marginTop: 6 },

  /* CARD DE ATENDIMENTO */
  appointment: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.surface,
    borderRadius: 20,
    padding: 14,
    marginBottom: 12,
    borderWidth: 1,
    borderColor: colors.border,
    ...shadow(0.05, 12, 5),
  },
  appointmentDone: { backgroundColor: colors.blush, opacity: 0.85 },
  timeBox: { width: 58, alignItems: 'center' },
  timeText: { fontSize: 16, fontWeight: '800', color: colors.roseDark },
  durationText: { fontSize: 11, color: colors.muted, marginTop: 2 },
  timeLine: {
    width: 3,
    alignSelf: 'stretch',
    borderRadius: 2,
    backgroundColor: colors.blushStrong,
    marginHorizontal: 12,
  },
  clientName: { fontSize: 15.5, fontWeight: '700', color: colors.text },
  strike: { textDecorationLine: 'line-through', color: colors.muted },
  serviceName: { fontSize: 13, color: colors.muted, marginTop: 3 },
  check: {
    width: 28,
    height: 28,
    borderRadius: 14,
    borderWidth: 2,
    borderColor: colors.blushStrong,
    alignItems: 'center',
    justifyContent: 'center',
    marginLeft: 8,
  },
  checkDone: { backgroundColor: colors.success, borderColor: colors.success },
  checkText: { fontSize: 14, fontWeight: '800', color: colors.success },
  remove: { paddingLeft: 12 },
  removeText: { fontSize: 14, color: colors.faint },

  /* LISTAS (clientes / serviços) */
  listItem: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.surface,
    borderRadius: 18,
    padding: 14,
    marginBottom: 10,
    borderWidth: 1,
    borderColor: colors.border,
    ...shadow(0.04, 10, 4),
  },
  avatar: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: colors.blush,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 14,
  },
  avatarText: { fontSize: 17, fontWeight: '800', color: colors.roseDark },
  price: { fontSize: 15, fontWeight: '700', color: colors.roseDark },

  /* CARD VAZIO */
  emptyCard: {
    backgroundColor: colors.surface,
    borderRadius: 22,
    paddingVertical: 36,
    paddingHorizontal: 24,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: colors.border,
    ...shadow(0.06, 14, 6),
  },
  emptyIconWrapper: {
    width: 64,
    height: 64,
    borderRadius: 32,
    backgroundColor: colors.blush,
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 14,
  },
  emptyIcon: { fontSize: 28, color: colors.rose },
  emptyTitle: { fontSize: 17, fontWeight: '700', color: colors.text },
  emptyDescription: {
    fontSize: 13.5,
    color: colors.muted,
    textAlign: 'center',
    marginTop: 8,
    lineHeight: 20,
  },

  /* NAVEGAÇÃO INFERIOR */
  navigation: {
    flexDirection: 'row',
    justifyContent: 'space-around',
    backgroundColor: colors.surface,
    paddingTop: 12,
    paddingBottom: Platform.OS === 'ios' ? 28 : 16,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    borderTopWidth: 1,
    borderColor: colors.border,
    shadowColor: '#C98B94',
    shadowOffset: { width: 0, height: -4 },
    shadowOpacity: 0.06,
    shadowRadius: 10,
    elevation: 10,
  },
  navButton: { alignItems: 'center', justifyContent: 'center', minWidth: 70 },
  navIconActive: { fontSize: 20, color: colors.rose, marginBottom: 2 },
  navLabelActive: { fontSize: 12, color: colors.rose, fontWeight: '700' },
  activeIndicator: { width: 5, height: 5, borderRadius: 2.5, backgroundColor: colors.rose, marginTop: 4 },
  navIcon: { fontSize: 20, color: colors.faint, marginBottom: 2 },
  navLabel: { fontSize: 12, color: colors.faint, fontWeight: '500' },

  /* MODAL */
  modalWrapper: { flex: 1, justifyContent: 'flex-end' },
  overlay: { position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0, backgroundColor: 'rgba(74,54,58,0.25)' },
  sheet: {
    backgroundColor: colors.bg,
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    paddingHorizontal: 24,
    paddingTop: 12,
    paddingBottom: Platform.OS === 'ios' ? 36 : 24,
  },
  sheetHandle: {
    alignSelf: 'center',
    width: 44,
    height: 5,
    borderRadius: 3,
    backgroundColor: colors.blushStrong,
    marginBottom: 18,
  },
  sheetTitle: { fontSize: 22, fontWeight: '800', color: colors.text },
  sheetSubtitle: { fontSize: 14, color: colors.muted, marginTop: 4, marginBottom: 8 },
  label: { fontSize: 13, fontWeight: '700', color: colors.roseDark, marginTop: 16, marginBottom: 8 },
  input: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 14,
    paddingHorizontal: 16,
    paddingVertical: 14,
    fontSize: 15,
    color: colors.text,
  },
  chip: {
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 16,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    marginRight: 8,
  },
  chipActive: { backgroundColor: colors.blushStrong, borderColor: colors.rose },
  chipText: { fontSize: 13.5, color: colors.muted, fontWeight: '600' },
  chipTextActive: { color: colors.roseDark },
  saveButton: { marginHorizontal: 0, marginTop: 26 },
  cancelButton: { alignItems: 'center', paddingVertical: 14 },
  cancelText: { color: colors.muted, fontSize: 14.5, fontWeight: '600' },
  editLink: { fontSize: 11.5, color: colors.faint, marginTop: 3, fontWeight: '500' },
});