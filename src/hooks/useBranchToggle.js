import { useCallback, useContext, useRef, useState } from "react";
import { useAuthState, useAuthActions } from "../context/AuthProvider";
import { LanguageContext } from "../components/Language";
import axiosInstance from "../apiConfig/apiRequests";

/** The branch title in the app language, falling back to any title it has. */
export const getBranchDisplayName = (branch, userLanguage) => {
  if (!branch) return "";

  return (
    branch.titles?.[userLanguage] ||
    branch.name ||
    (branch.titles && Object.values(branch.titles).find(Boolean)) ||
    ""
  );
};

/**
 * Opens or temporarily closes the current branch. Shared by the drawer and
 * the Settings screen so both show the same state and messages.
 */
export default function useBranchToggle() {
  const { domain, branchid, branchEnabled } = useAuthState();
  const { setBranchEnabled, handleError, clearErrors } = useAuthActions();
  const { dictionary } = useContext(LanguageContext);
  const [loading, setLoading] = useState(false);
  const loadingRef = useRef(false);

  const toggleBranch = useCallback(async () => {
    if (loadingRef.current || !domain || !branchid) return;

    const newStatus = !branchEnabled;
    loadingRef.current = true;
    setLoading(true);

    try {
      const resp = await axiosInstance.post(
        `https://${domain}/api/v1/admin/branchActivity`,
        {
          branchid,
          enabled: newStatus ? 1 : 0,
        }
      );

      const result = resp?.data?.data;

      if (typeof result === "boolean") {
        // API returns open status: true = open/enabled, false = closed
        setBranchEnabled(result);

        if (!result) {
          handleError(
            { message: dictionary?.["orders.branchDisabled"] || "Branch is temporarily closed" },
            "BRANCH_TEMPORARILY_CLOSED",
            { persistent: true }
          );
        } else {
          clearErrors();
        }
      } else {
        console.warn("Unexpected response in toggleBranch:", resp?.data);
        handleError(new Error("Invalid toggle response format"), "TOGGLE_BRANCH_INVALID");
      }
    } catch (error) {
      console.error("Branch toggle failed:", error);
      handleError(error, "TOGGLE_BRANCH_ERROR");
    } finally {
      loadingRef.current = false;
      setLoading(false);
    }
  }, [domain, branchid, branchEnabled, setBranchEnabled, handleError, clearErrors, dictionary]);

  return { toggleBranch, loading, branchEnabled };
}
