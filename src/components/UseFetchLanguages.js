// useFetchLanguages.js
import { useState, useEffect } from 'react';
import axiosInstance from '../apiConfig/apiRequests';

/**
 * The languages of the current domain.
 *
 * `source` is the languages URL the list was fetched from. When the domain
 * changes, the old list is dropped straight away and `source` no longer
 * matches the new URL until the new list arrives, so callers never apply one
 * domain's languages to another.
 */
export const useFetchLanguages = (apiUrls) => {
  const [result, setResult] = useState({ source: null, languages: [] });
  const url = apiUrls?.languages ?? null;

  useEffect(() => {
    let cancelled = false;
    setResult({ source: null, languages: [] });

    if (!url) {
      return () => { cancelled = true; };
    }

    const fetchLanguages = async () => {
      try {
        const response = await axiosInstance.post(url);
        if (cancelled) return;
        const list = Array.isArray(response.data?.languages) ? response.data.languages : [];
        setResult({ source: url, languages: list });
      } catch (error) {
        console.error('Error fetching languages:', error);
        if (!cancelled) {
          setResult({ source: url, languages: [] });
        }
      }
    };

    fetchLanguages();

    return () => {
      cancelled = true;
    };
  }, [url]);

  return result;
};
