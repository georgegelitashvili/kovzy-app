import axiosInstance from "../apiConfig/apiRequests";
import { appAlert } from "./appAlert";

const parseTimeToMinutes = (time) => {
  const [hours, minutes, seconds] = time.split(':').map(Number);
  return hours * 60 + minutes + (seconds || 0) / 60;
};

const formatDateToLocal = (date) => {
  if (!(date instanceof Date) || isNaN(date)) return "Invalid Date";
  const pad = (num) => num.toString().padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`;
};

const subtractTime = (baseTime, hours = 0, minutes = 0, seconds = 0) => {
  const time = new Date(baseTime);
  if (isNaN(time)) return "Invalid base time";
  time.setHours(time.getHours() - hours);
  time.setMinutes(time.getMinutes() - minutes);
  time.setSeconds(time.getSeconds() - seconds);
  return time;
};

const addDurationToNow = (delay) => {
  const totalMinutes = typeof delay === 'number'
    ? delay
    : parseTimeToMinutes(delay);
  if (!Number.isFinite(totalMinutes) || totalMinutes <= 0) {
    return null;
  }
  const scheduled = new Date();
  scheduled.setMinutes(scheduled.getMinutes() + Math.round(totalMinutes));
  scheduled.setSeconds(0);
  return scheduled;
};

export const handleSetDeliveryScheduled = async ({
  delay,
  itemId,
  options,
  dictionary,
  setLoadingOptions,
  setPickerVisible,
  setLoading,
  onSuccess,
}) => {
  setLoadingOptions?.(false);

  const scheduledDate = addDurationToNow(delay);
  if (!scheduledDate) {
    appAlert(
      dictionary?.["general.alerts"] || "Alert",
      dictionary?.["orders.scheduleInvalid"] || "Please select a valid time (default 30 minutes).",
      undefined,
      { kind: "error" }
    );
    return false;
  }

  const deliveryScheduled = formatDateToLocal(scheduledDate);

  try {
    setLoading?.(true);
    const resp = await axiosInstance.post(options.url_setDeliveryScheduled, {
      Orderid: itemId,
      delivery_scheduled: deliveryScheduled,
    });

    const data = resp?.data?.data ?? resp?.data;
    if (data?.status === 0) {
      appAlert(
        dictionary?.["general.alerts"] || "Alert",
        `${dictionary?.["orders.scheduleSuccess"] || "Scheduled for"}: ${data.delivery_scheduled || deliveryScheduled}`,
        [
          {
            text: dictionary?.["okay"] || "OK",
            onPress: () => {
              setPickerVisible?.(false);
              onSuccess?.(data.delivery_scheduled || deliveryScheduled);
            },
          },
        ],
        { kind: "success" }
      );
      return true;
    }

    appAlert(
      dictionary?.["general.alerts"] || "Alert",
      // The server's text is not in the app's language: show ours (and log it).
      dictionary?.["orders.scheduleError"] || "Failed to set scheduled time",
      undefined,
      { kind: "error" }
    );
    if (data?.message) console.log("[schedule] server message:", data.message);
    return false;
  } catch (error) {
    console.error("Error setting delivery_scheduled:", error);
    appAlert(
      dictionary?.["general.alerts"] || "Alert",
      dictionary?.["orders.scheduleError"] || "Failed to set scheduled time",
      undefined,
      { kind: "error" }
    );
    return false;
  } finally {
    setLoading?.(false);
  }
};

export const handleDelaySet = ({
  delay,
  deliveryScheduled,
  scheduled,
  itemId,
  options,
  dictionary,
  setLoadingOptions,
  setPostponeOrder,
  setPickerVisible,
  setLoading
}) => {
  setLoadingOptions(false);
  const alertTitle = dictionary?.["general.alerts"] || "Alert";
  const fail = (key, fallback) => {
    appAlert(alertTitle, dictionary?.[key] || fallback, undefined, { kind: "error" });
    return false;
  };

  if (!deliveryScheduled) {
    return fail("orders.noScheduledTime", "This order has no scheduled time");
  }

  const deliveryScheduledTime = new Date(deliveryScheduled.replace(' ', 'T'));
  if (isNaN(deliveryScheduledTime)) {
    return fail("orders.noScheduledTime", "This order has no scheduled time");
  }

  // The popup no longer offers less than the restaurant's minimum; this stays
  // as a safety net for any other caller.
  const delayMinutes = parseTimeToMinutes(delay);
  const defaultDelayMinutes = parseTimeToMinutes(scheduled?.delay_time || '0:30:00');
  const effectiveDelay = delayMinutes < defaultDelayMinutes ? (scheduled?.delay_time || delay) : delay;

  const [delayHours, delayMinutesUsed, delaySeconds] = effectiveDelay.split(':').map(Number);
  const adjustedTime = subtractTime(deliveryScheduledTime, delayHours, delayMinutesUsed, delaySeconds);

  if (isNaN(adjustedTime)) {
    console.error("Invalid adjusted time:", adjustedTime);
    return fail("orders.timeAlreadyPassed", "That time has already passed");
  }

  if (adjustedTime.getTime() <= Date.now()) {
    return fail("orders.timeAlreadyPassed", "That time has already passed");
  }

  if (adjustedTime.getTime() >= deliveryScheduledTime.getTime()) {
    return fail("orders.postponeTooLate", "The order can’t be postponed past its scheduled time.");
  }

  const until = formatDateToLocal(adjustedTime);
  setPostponeOrder(true);

  return axiosInstance
    .post(options.url_delayOrders, {
      Orderid: itemId,
      orderDelayTime: until
    })
    .then((resp) => {
      const data = resp?.data?.data ?? resp?.data;
      if (data?.status === 0) {
        appAlert(
          alertTitle,
          (dictionary?.["orders.postponedUntilFull"] || "Postponed until {time}").replace("{time}", until),
          [
            {
              text: dictionary?.["okay"] || "OK",
              onPress: () => setPickerVisible(false),
            },
          ],
          { kind: "success" }
        );
        return true;
      }
      return fail("orders.postponeError", "Couldn’t postpone the order. Please try again.");
    })
    .catch((error) => {
      console.error("Error delaying order:", error);
      return fail("orders.postponeError", "Couldn’t postpone the order. Please try again.");
    })
    .finally(() => {
      setPostponeOrder(false);
      setLoading(false);
    });
};
