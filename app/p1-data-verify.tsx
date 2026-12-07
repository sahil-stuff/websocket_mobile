import React, { useEffect, useRef, useState } from 'react';
import { Text, View } from 'react-native';
import { Redirect, useLocalSearchParams } from 'expo-router';
import { useSelector } from 'react-redux';
import { RootState } from '../src/store';
import type { DeviceValidationResult } from '../src/core/storage/__dev__/runP1DataDeviceValidation';
import type { AstraDeviceValidationResult } from '../src/core/storage/__dev__/runAstraDeviceValidation';

export default function P1DataVerifyScreen() {
  const isHydrated = useSelector((state: RootState) => state.auth.isHydrated);
  const params = useLocalSearchParams<{ suite?: string; mode?: string }>();
  const [result, setResult] = useState<DeviceValidationResult | null>(null);
  const [astraResult, setAstraResult] = useState<AstraDeviceValidationResult | null>(null);
  const startedRef = useRef(false);

  useEffect(() => {
    if (!__DEV__ || !isHydrated || startedRef.current) return;
    startedRef.current = true;
    if (params.suite === 'astra') {
      const mode = (params.mode === 'seed' || params.mode === 'verify-restart' ? params.mode : 'full') as
        | 'full'
        | 'seed'
        | 'verify-restart';
      const { runAstraDeviceValidation } = require('../src/core/storage/__dev__/runAstraDeviceValidation');
      runAstraDeviceValidation(mode)
        .then(setAstraResult)
        .catch((err: any) => {
          setAstraResult({
            passed: false,
            mode,
            p0MsgPreKillPassed: false,
            p0MsgRestartPassed: false,
            p0CallPassed: false,
            p1RelSoakPassed: false,
            errors: [err?.message || String(err)],
            timestamp: new Date().toISOString(),
          });
        });
      return;
    }

    const { runP1DataDeviceValidation } = require('../src/core/storage/__dev__/runP1DataDeviceValidation');
    runP1DataDeviceValidation(10)
      .then(setResult)
      .catch((err: any) => {
        setResult({
          passed: false,
          cyclesCompleted: 0,
          totalCycles: 10,
          dbNameA: '',
          dbNameB: '',
          mediaDirA: '',
          mediaDirB: '',
          sqliteFilesPresent: [],
          legacyDbCreated: false,
          errors: [err?.message || String(err)],
          timestamp: new Date().toISOString(),
        });
      });
  }, [isHydrated, params.suite, params.mode]);

  if (!__DEV__) {
    return <Redirect href={'/' as any} />;
  }

  const activeResult = params.suite === 'astra' ? astraResult : result;

  return (
    <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: '#09080f', padding: 24 }}>
      <Text style={{ color: '#fff', fontSize: 18, fontWeight: 'bold', marginBottom: 12 }}>
        {params.suite === 'astra' ? 'ASTRA P0-MSG / P0-CALL / P1-REL Validation' : 'P1-DATA 10-Cycle Android Validation'}
      </Text>
      <Text style={{ color: activeResult?.passed ? '#22c55e' : '#f59e0b', fontSize: 15 }}>
        {params.suite === 'astra'
          ? astraResult
            ? `${astraResult.passed ? 'PASS' : 'FAIL'} (${astraResult.mode})`
            : isHydrated
            ? 'Running ASTRA device validation...'
            : 'Waiting for auth hydration...'
          : result
          ? `${result.passed ? 'PASS' : 'FAIL'} (${result.cyclesCompleted}/${result.totalCycles})`
          : isHydrated
          ? 'Running 10-cycle expo-sqlite validation...'
          : 'Waiting for auth hydration...'}
      </Text>
    </View>
  );
}
