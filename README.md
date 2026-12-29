# T20 Cricket Analytics

## Run

Extract the ZIP. From the t20_release folder run `python3 -m http.server 8000`, then open http://localhost:8000. The site needs a local HTTP server. For GitHub Pages, upload the folder contents, including .nojekyll, data and fonts, to the repository root and enable Pages.

## What changed

RAA, WAA and Impact now use a common team-ball outcome. Bowling reverses the batting-side values. Contextual calculations exclude wides. Non-wide team runs include extras, and team wickets include run-outs. Wicket value is assigned to the dismissed batter. These contextual values can therefore differ from conventional credited bowling wickets and batter runs.

The men’s model is fitted retrospectively on IPL, T20Is, BBL, PSL and SA20 from 2015 through the end of the supplied archive. It includes 2026 and should not be used as an out-of-time prediction. Other men’s competitions use this baseline as an approximation. Women’s models use eligible supplied matches through 2023. Par uses past matches with nested, variance-based shrinkage. The reference men’s cohort uses its own par history. The resource curve and XGBoost fits are independently estimated.

WPA uses a score-ratio probability curve with exponent six. Adjusted Impact is an experimental, retrospective opponent adjustment with a 200-ball prior. It is recalculated from the revised raw Impact. Neither model is verified as an exact reproduction of the Primer or Big Hit Cricket.

## Validation

The audit compares 40 IPL 2026 players for Impact, RAA/100 and WAA/100, and 31 for WPA. The published and local ball counts differ for some players, so these are aggregate comparisons. See audit/primer_ipl_2026_v2.csv for the individual results and audit/validation_summary.json for mean absolute differences.

| Metric | Previous model | Revised model |
| --- | ---: | ---: |
| Impact | 36.87 | 21.59 |
| RAA/100 | 14.31 | 9.09 |
| WAA/100 | 0.73 | 0.56 |
| WPA | 0.396 | 0.222 |

The men’s reference fit includes the evaluation season. These figures measure agreement, not independent predictive accuracy. The separate scope_benchmark_train_2025.json reports a pre-2026 fit. The WPA holdout report uses resource curves fitted through 2023 and evaluates eligible decided matches from 2024 onward. Its ball-weighted Brier score is 0.168 and 10-bin calibration error is 0.011. The full-model calibration report is partly in-sample.

Conservation checks cover all 34 T20 competition groups. The coverage audit reports zero missing matches and scorecard mismatches relative to the supplied archive, after excluding the expunged IPL match. This does not establish complete worldwide coverage. The Hundred is conventional-only. See audit/coverage_gaps.md for source limitations.

## Rebuild

See model_source/README.md. The original Cricsheet archive is not included. The site works without Python dependencies beyond the local HTTP server.

## Sources

Ball data from [Cricsheet](https://cricsheet.org/) under [ODC-BY 1.0](https://opendatacommons.org/licenses/by/1-0/). Methodology informed by [Himanish Ganjoo’s T20 Metrics: A Primer](https://hganjoo.github.io/t20basics/). The reference comparisons use its tables 4, 5, 7 and 8. Font licenses are included in fonts/.

## Combined validation release

Open About → Combined validation report for the WAA, RAA, Impact, WPA and coverage checks. The experimental phase corrections remain excluded from production metrics. They were evaluated retrospectively and do not establish the Primer's exact method. The website methodology description and reference comparison link have been corrected.

The supplied archive reconciliation found zero missing in-scope matches, delivery mismatches or scorecard mismatches, after excluding the expunged IPL match. Worldwide completeness remains unverified. Contextual coverage is narrower than conventional coverage.

The additional scripts in model_source/full_validation and model_source/rolling_validation require prepared data in multi_t20/work_v3. Run the scripts from the original project layout after preparing that directory. The report generator expects the release folder to be named t20_final.
