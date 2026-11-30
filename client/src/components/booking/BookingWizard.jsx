import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { api } from '@/api/client';
import { ACCOMMODATIONS, EXTRAS } from '@/data/fallbackData';
import { useLocations } from '@/hooks/useLocations';
import { addDays, todayInSantiago } from '@/utils/dates';
import { isTrustedFlowRedirectUrl } from '@/utils/flowUrl';
import { formatCLP } from '@/utils/formatCLP';
import styles from './BookingWizard.module.css';
import { StepConfirmation } from './StepConfirmation';
import { StepCustomer } from './StepCustomer';
import { StepPayment } from './StepPayment';
import { StepPeriod } from './StepPeriod';
import { WizardStepper } from './WizardStepper';

function createIdempotencyKey() {
  if (typeof crypto !== 'undefined' && crypto.randomUUID) {
    return crypto.randomUUID();
  }
  return `bq-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

export function BookingWizard({ initialSlug }) {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { accommodations } = useLocations();

  const unitList = accommodations.length > 0 ? accommodations : ACCOMMODATIONS;
  const resolvedSlug =
    unitList.some((a) => a.slug === initialSlug)
      ? initialSlug
      : unitList[0]?.slug || 'brisa-marina';

  const [selectedSlug, setSelectedSlug] = useState(resolvedSlug);
  const [step, setStep] = useState(1);

  const [checkIn, setCheckIn] = useState(() => searchParams.get('checkIn') || '');
  const [checkOut, setCheckOut] = useState(() => searchParams.get('checkOut') || '');
  const [guests, setGuests] = useState(() => {
    const q = Number(searchParams.get('guests'));
    return q >= 1 ? q : 2;
  });
  const [selectedExtras, setSelectedExtras] = useState([]);
  const [paymentMode, setPaymentMode] = useState('deposit');

  const [customer, setCustomer] = useState({
    fullName: '',
    email: '',
    phone: '',
    rut: '',
  });
  const [notes, setNotes] = useState('');

  const [extrasCatalog, setExtrasCatalog] = useState(EXTRAS);
  const [todayStr, setTodayStr] = useState(() => todayInSantiago());
  const [unavailableNights, setUnavailableNights] = useState([]);
  const [availabilityLoading, setAvailabilityLoading] = useState(false);
  const [availabilityError, setAvailabilityError] = useState('');

  const [quote, setQuote] = useState(null);
  const [quoteLoading, setQuoteLoading] = useState(false);

  const [pendingBooking, setPendingBooking] = useState(null);
  const [idempotencyKey, setIdempotencyKey] = useState(() => createIdempotencyKey());
  const [confirmationData, setConfirmationData] = useState(null);
  const [paymentGateway, setPaymentGateway] = useState({
    mock: true,
    environment: 'mock',
  });

  useEffect(() => {
    if (initialSlug && unitList.some((a) => a.slug === initialSlug)) {
      setSelectedSlug(initialSlug);
    }
  }, [initialSlug, unitList]);

  const activeAccommodation = useMemo(
    () => unitList.find((a) => a.slug === selectedSlug) || unitList[0],
    [unitList, selectedSlug]
  );

  useEffect(() => {
    if (activeAccommodation && guests > activeAccommodation.capacityMax) {
      setGuests(activeAccommodation.capacityMax);
    }
  }, [activeAccommodation, guests]);

  useEffect(() => {
    let active = true;
    api
      .getExtras()
      .then((res) => {
        if (active && Array.isArray(res?.items) && res.items.length > 0) {
          const merged = res.items.map((item) => {
            if (item.allowedAccommodationTypes !== undefined) return item;
            const fallbackMatch = EXTRAS.find((f) => f.slug === item.slug);
            return fallbackMatch
              ? { ...item, allowedAccommodationTypes: fallbackMatch.allowedAccommodationTypes }
              : item;
          });
          setExtrasCatalog(merged);
        }
      })
      .catch(() => {});

    api
      .getConfig()
      .then((cfg) => {
        if (!active) return;
        if (cfg?.today) {
          setTodayStr(cfg.today);
        }
        if (cfg?.payment) {
          const isMock = cfg.payment.mock !== false;
          setPaymentGateway({
            mock: isMock,
            environment: cfg.payment.environment || (isMock ? 'mock' : 'sandbox'),
          });
        }
      })
      .catch(() => {});

    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!activeAccommodation) return;
    setSelectedExtras((prev) => {
      const next = prev.filter((item) => {
        const catalogExtra = extrasCatalog.find((e) => e.slug === item.slug);
        if (!catalogExtra) return true;
        const allowed = catalogExtra.allowedAccommodationTypes;
        return !allowed || allowed.includes(activeAccommodation.type);
      });
      return next.length === prev.length ? prev : next;
    });
  }, [activeAccommodation, extrasCatalog]);

  const loadAvailability = useCallback(
    async (slug) => {
      setUnavailableNights([]);
      setAvailabilityLoading(true);
      setAvailabilityError('');
      try {
        const res = await api.getAvailability(slug, todayStr, addDays(todayStr, 240));
        setUnavailableNights(res?.unavailableNights || []);
      } catch {
        setAvailabilityError('No pudimos cargar las fechas ocupadas. Intenta nuevamente.');
      } finally {
        setAvailabilityLoading(false);
      }
    },
    [todayStr]
  );

  useEffect(() => {
    if (!selectedSlug) return undefined;
    let active = true;
    setUnavailableNights([]);
    setAvailabilityLoading(true);
    setAvailabilityError('');

    api
      .getAvailability(selectedSlug, todayStr, addDays(todayStr, 240))
      .then((res) => {
        if (active) {
          setUnavailableNights(res?.unavailableNights || []);
        }
      })
      .catch(() => {
        if (active) {
          setAvailabilityError('No pudimos cargar las fechas ocupadas. Intenta nuevamente.');
        }
      })
      .finally(() => {
        if (active) {
          setAvailabilityLoading(false);
        }
      });

    return () => {
      active = false;
    };
  }, [selectedSlug, todayStr]);

  useEffect(() => {
    if (!selectedSlug || !checkIn || !checkOut) {
      setQuote(null);
      return undefined;
    }

    let active = true;
    setQuoteLoading(true);
    api
      .postQuote({
        accommodationSlug: selectedSlug,
        checkIn,
        checkOut,
        guests,
        extras: selectedExtras,
        paymentMode,
      })
      .then((res) => {
        if (active) setQuote(res);
      })
      .catch(() => {
        if (active) setQuote(null);
      })
      .finally(() => {
        if (active) setQuoteLoading(false);
      });

    return () => {
      active = false;
    };
  }, [selectedSlug, checkIn, checkOut, guests, selectedExtras, paymentMode]);

  const handleSelectUnit = (slug) => {
    if (slug === selectedSlug || step === 4) return;
    const nextUnit = unitList.find((u) => u.slug === slug);
    setSelectedSlug(slug);
    setUnavailableNights([]);
    setCheckIn('');
    setCheckOut('');
    setQuote(null);
    if (nextUnit) {
      setSelectedExtras((prev) =>
        prev.filter((item) => {
          const catalogExtra = extrasCatalog.find((e) => e.slug === item.slug);
          if (!catalogExtra) return false;
          const allowed = catalogExtra.allowedAccommodationTypes;
          return !allowed || allowed.includes(nextUnit.type);
        })
      );
    }
    setPendingBooking(null);
    setIdempotencyKey(createIdempotencyKey());
    if (step > 1) setStep(1);
    navigate(`/reservar/${slug}`, { replace: true });
  };

  const handleChangeDates = ({ checkIn: nextIn, checkOut: nextOut }) => {
    setCheckIn(nextIn);
    setCheckOut(nextOut);
    setPendingBooking(null);
    setIdempotencyKey(createIdempotencyKey());
  };

  const handleChangeExtra = (slug, quantity) => {
    setSelectedExtras((prev) => {
      const filtered = prev.filter((item) => item.slug !== slug);
      if (quantity > 0) {
        return [...filtered, { slug, quantity }];
      }
      return filtered;
    });
    setPendingBooking(null);
    setIdempotencyKey(createIdempotencyKey());
  };

  const handleChangeGuests = (nextGuests) => {
    setGuests(nextGuests);
    setPendingBooking(null);
    setIdempotencyKey(createIdempotencyKey());
  };

  const handleSubmitPayment = async ({
    paymentMode: chosenMode,
    methodDetail,
    simulationOutcome,
  }) => {
    let activeBooking = pendingBooking;

    if (!activeBooking || activeBooking.paymentMode !== chosenMode) {
      const created = await api.createBooking(
        {
          accommodationSlug: selectedSlug,
          checkIn,
          checkOut,
          guests,
          extras: selectedExtras,
          paymentMode: chosenMode,
          customer: {
            fullName: customer.fullName.trim(),
            email: customer.email.trim(),
            phone: customer.phone.trim(),
            rut: customer.rut?.trim() || undefined,
          },
          notes: notes?.trim() || undefined,
          acceptTerms: true,
        },
        idempotencyKey
      );
      activeBooking = {
        code: created.booking.code,
        accessToken: created.accessToken,
        flowToken: created.payment.flowToken,
        redirectUrl: created.payment?.redirectUrl || '',
        mock: created.payment?.mock,
        paymentMode: chosenMode,
      };
      setPendingBooking(activeBooking);
    } else if (!activeBooking.flowToken) {
      const retried = await api.retryBookingPayment(
        activeBooking.code,
        activeBooking.accessToken
      );
      activeBooking = {
        ...activeBooking,
        flowToken: retried.payment.flowToken,
        redirectUrl: retried.payment?.redirectUrl || '',
        mock: retried.payment?.mock,
      };
      setPendingBooking(activeBooking);
    }

    const useMockSimulation =
      activeBooking.mock === true ||
      (activeBooking.mock === undefined && paymentGateway.mock);

    if (!useMockSimulation) {
      if (!isTrustedFlowRedirectUrl(activeBooking.redirectUrl)) {
        throw new Error('La URL de pago devuelta por Flow no es válida.');
      }
      window.location.assign(activeBooking.redirectUrl);
      return { redirecting: true };
    }

    const simRes = await api.simulateFlowPayment({
      flowToken: activeBooking.flowToken,
      outcome: simulationOutcome,
      methodDetail,
    });

    if (simRes.result === 'rejected') {
      setPendingBooking({ ...activeBooking, flowToken: null, redirectUrl: '' });
      return { rejected: true, message: simRes.message };
    }

    setConfirmationData({
      booking: simRes.booking,
      payment: simRes.payment,
      emails: simRes.emails || [],
      accessToken: simRes.accessToken || activeBooking.accessToken,
    });
    setStep(4);
    return { paid: true };
  };

  return (
    <div className={styles.wizardWrapper}>
      {step < 4 && (
        <div className={styles.selectorCard}>
          <div className={styles.selectorHeader}>
            <span className={styles.selectorTitle}>Alojamiento Seleccionado</span>
            <span className={styles.selectorHint}>
              Puedes cambiar de cabaña o casa en cualquier momento antes de confirmar.
            </span>
          </div>

          <div className={styles.unitPillsGrid}>
            {unitList.map((unit) => {
              const active = unit.slug === selectedSlug;
              return (
                <button
                  key={unit.slug}
                  type="button"
                  className={`${styles.unitPill} ${active ? styles.unitPillActive : ''}`}
                  aria-pressed={active}
                  onClick={() => handleSelectUnit(unit.slug)}
                >
                  <span className={styles.unitPillLocation}>{unit.locationName}</span>
                  <span className={styles.unitPillName}>{unit.name}</span>
                  <span className={styles.unitPillMeta}>
                    Hasta {unit.capacityMax} pers. • {formatCLP(unit.pricePerNight)}/noche
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      )}

      <WizardStepper
        currentStep={step}
        onStepClick={(nextStep) => {
          if (step < 4 && nextStep < step) setStep(nextStep);
        }}
      />

      {step === 1 && activeAccommodation && (
        <StepPeriod
          accommodation={activeAccommodation}
          unavailableNights={unavailableNights}
          todayStr={todayStr}
          checkIn={checkIn}
          checkOut={checkOut}
          guests={guests}
          extrasCatalog={extrasCatalog}
          selectedExtras={selectedExtras}
          quote={quote}
          quoteLoading={quoteLoading}
          availabilityLoading={availabilityLoading}
          availabilityError={availabilityError}
          onChangeDates={handleChangeDates}
          onChangeGuests={handleChangeGuests}
          onChangeExtra={handleChangeExtra}
          onNext={() => setStep(2)}
        />
      )}

      {step === 2 && (
        <StepCustomer
          customer={customer}
          notes={notes}
          onChangeCustomer={setCustomer}
          onChangeNotes={setNotes}
          onBack={() => setStep(1)}
          onNext={() => setStep(3)}
        />
      )}

      {step === 3 && activeAccommodation && (
        <StepPayment
          accommodation={activeAccommodation}
          checkIn={checkIn}
          checkOut={checkOut}
          guests={guests}
          customer={customer}
          quote={quote}
          paymentMode={paymentMode}
          isFlowMock={paymentGateway.mock}
          flowEnvironment={paymentGateway.environment}
          onChangePaymentMode={(mode) => {
            setPaymentMode(mode);
            setIdempotencyKey(createIdempotencyKey());
          }}
          onBack={() => setStep(2)}
          onGoToDates={() => {
            setStep(1);
            loadAvailability(selectedSlug);
          }}
          onSubmitPayment={handleSubmitPayment}
        />
      )}

      {step === 4 && <StepConfirmation confirmationData={confirmationData} />}
    </div>
  );
}
