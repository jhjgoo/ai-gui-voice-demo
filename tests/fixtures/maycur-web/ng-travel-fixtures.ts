/**
 * Sanitized minimal DOM fixtures derived from real Maycur NG Web baseline traces
 * (27c7fab2 / 0d94620a / 82a8dcb4, 2026-12-08). No real user data or credentials.
 */

export const MAYCUR_NG_SKELETON_LOADING_HTML = `
<div id="root">
  <section class="maycur-layout">
    <header class="maycur-layout-header">
      <ul class="maycur-menu maycur-menu-root" role="menu"></ul>
    </header>
    <main class="maycur-layout-content">
      <div class="maycur-skeleton maycur-skeleton-active">
        <div class="maycur-skeleton-content">
          <h3 class="maycur-skeleton-title"></h3>
        </div>
      </div>
    </main>
  </section>
</div>
`

export const MAYCUR_NG_TRAVEL_MODAL_HTML = `
<div id="root">
  <section class="maycur-layout">
    <main class="maycur-layout-content">
      <form class="ant-form ant-form-horizontal">
        <div class="ant-form-item has-error">
          <div class="ant-form-item-label"><label for="department">部门</label></div>
          <div class="ant-form-item-control-wrapper">
            <div class="ant-form-item-control">
              <div data-test="receipt-department">
                <div class="department-field-select"><span class="empty-text">请选择部门</span></div>
              </div>
              <div class="ant-form-explain">请选择费用承担部门</div>
            </div>
          </div>
        </div>
      </form>
    </main>
  </section>
  <div class="ant-modal-wrap travel-detail-wrapper" role="dialog">
    <div class="ant-modal">
      <div class="ant-modal-header"><div class="ant-modal-title">新建行程</div></div>
      <div class="ant-modal-body">
        <section class="mk-form">
          <div class="mkbs-form-item">
            <div class="mkbs-form-item-header">
              <div class="mkbs-form-item-label required">起止城市</div>
            </div>
            <div class="mkbs-form-item-body">
              <div class="formchef-field-wrapper">
                <div class="mkbs-city-pair-field city-pair">
                  <div class="mkbs-city-pair-field_departure">
                    <div class="mkbs-city-field-display-value"><span class="placeholder">出发地</span></div>
                  </div>
                  <div class="mkbs-city-pair-field_range-picker-separator">~</div>
                  <div class="mkbs-city-pair-field_destination">
                    <div class="mkbs-city-field-display-value"><span class="placeholder">目的地</span></div>
                  </div>
                </div>
              </div>
            </div>
          </div>
          <div class="mkbs-form-item">
            <div class="mkbs-form-item-header">
              <div class="mkbs-form-item-label required">开始时间</div>
            </div>
            <div class="mkbs-form-item-body">
              <div class="formchef-field-wrapper">
                <div class="mkbs-date-field startDate">
                  <span class="mkbs-date-field_normal ant-calendar-picker">
                    <div>
                      <input readonly placeholder="请选择开始时间" class="ant-calendar-picker-input ant-input" />
                    </div>
                  </span>
                </div>
              </div>
            </div>
          </div>
          <div class="mkbs-form-item">
            <div class="mkbs-form-item-header">
              <div class="mkbs-form-item-label required">单程往返</div>
            </div>
            <div class="mkbs-form-item-body">
              <div class="formchef-field-wrapper">
                <div class="ant-select ant-select-enabled">
                  <div class="ant-select-selection ant-select-selection--single" role="combobox" aria-expanded="false" tabindex="0">
                    <div class="ant-select-selection__rendered">
                      <div class="ant-select-selection-selected-value" title="往返">往返</div>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>
      </div>
    </div>
  </div>
</div>
`

export const GENERIC_ANTD_NON_MAYCUR_HTML = `
<div id="app">
  <form class="ant-form ant-form-horizontal">
    <div class="ant-form-item">
      <div class="ant-form-item-label"><label>标题</label></div>
      <div class="ant-form-item-control"><input class="ant-input" type="text" /></div>
    </div>
  </form>
</div>
`
