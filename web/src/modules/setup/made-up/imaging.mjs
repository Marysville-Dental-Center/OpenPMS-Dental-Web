// SPDX-License-Identifier: AGPL-3.0-or-later
// Made-up imaging devices and mount layouts.

const device = (at, Description, ComputerName, DeviceType, TwainName) => ({
  ImagingDeviceNum: 6701 + at,
  Description,
  ComputerName,
  DeviceType,
  TwainName,
  ItemOrder: at,
  ShowTwainUI: true,
});
const item = (MountItemDefNum, ItemOrder, Xpos, more = {}) => ({
  MountItemDefNum,
  ItemOrder,
  Xpos,
  Ypos: 0,
  Width: 400,
  Height: 300,
  RotateOnAcquire: 0,
  ToothNumbers: "",
  TextShowing: "",
  FontSize: 0,
  Guide: null,
  ...more,
});
const layout = (MountDefNum, Description, Items, more = {}) => ({
  MountDefNum,
  Description,
  ItemOrder: MountDefNum - 6801,
  Width: 1200,
  Height: 300,
  ColorBack: -16777216,
  ColorFore: -1,
  ColorTextBack: -16777216,
  ScaleValue: "50 1 mm",
  DefaultCat: 3203,
  FlipOnAcquire: false,
  AdjModeAfterSeries: false,
  IsPhotoMount: false,
  Items,
  ...more,
});

export function makeImaging({ lists, table, refuse, check, touch }) {
  lists.ImagingDevices = [
    device(0, "Sensor, room 1", "ROOM-1", "TwainRadiograph", "Sample Sensor TWAIN"),
    device(1, "Plate reader", "", "TwainMulti", "Trial Plate TWAIN"),
  ];
  let mounts = [
    layout(6801, "Two bitewings", [
      item(6851, 0, 800, { TextShowing: "Patient: [NameLF]", FontSize: 20 }),
      item(6852, 1, 0, { ToothNumbers: "2,3,30,31" }),
      item(6853, 2, 400, { ToothNumbers: "14,15,18,19", RotateOnAcquire: 180 }),
    ]),
    layout(
      6802,
      "Before and after",
      [
        item(6861, 1, 0, { Guide: { GuideLabel: "Before", IsMirror: false, SlotKind: "Intraoral" } }),
        item(6862, 2, 600, { Guide: { GuideLabel: "After", IsMirror: false, SlotKind: "Extraoral" } }),
      ],
      { IsPhotoMount: true, ColorBack: -1, ColorFore: -16777216 },
    ),
  ];
  const show = () => {
    lists.MountDefs = mounts.map(({ Items: _, IsPhotoMount: __, ...one }) => one);
    lists.MountItemDefs = mounts.flatMap(({ MountDefNum, Items }) =>
      Items.map(({ Guide: _, ...one }) => ({ ...one, MountDefNum })),
    );
    lists.MountItemDefGuides = mounts.flatMap(({ Items }) =>
      Items.flatMap(({ MountItemDefNum, Guide }) =>
        Guide ? [{ MountItemDefGuideNum: MountItemDefNum, MountItemDefNum, ...Guide }] : [],
      ),
    );
  };
  show();
  let next = 6900;
  const number = () => {
    next += 1;
    return next;
  };
  return {
    ...table("imagingdevices", "ImagingDevices", "ImagingDeviceNum", { ShowTwainUI: false }),
    "POST /api/v1/imagingdevices/Reorder": (_user, { Items }) => {
      for (const { ImagingDeviceNum, ItemOrder } of Items)
        lists.ImagingDevices.find((one) => one.ImagingDeviceNum === ImagingDeviceNum).ItemOrder = ItemOrder;
    },
    "GET /api/v1/mountdefs/{}/Whole": (_user, _given, key) =>
      mounts.find(({ MountDefNum }) => MountDefNum === key) ?? refuse(404, "not_found", "It is no longer there."),
    "POST /api/v1/mountdefs/Save": (_user, { Items, ...given }, _number, ifMatch) => {
      const key = given.MountDefNum ?? number();
      if (given.MountDefNum) check(`mountdefs ${key}`, ifMatch);
      let order = 0;
      const row = {
        ItemOrder: mounts.length,
        ...mounts.find(({ MountDefNum }) => MountDefNum === key),
        ...given,
        MountDefNum: key,
        Items: Items.map((one) => {
          if (!one.TextShowing) order += 1;
          return { MountItemDefNum: number(), ...one, ItemOrder: one.TextShowing ? 0 : order };
        }),
      };
      mounts = [...mounts.filter(({ MountDefNum }) => MountDefNum !== key), row];
      touch(`mountdefs ${key}`);
      show();
      return row;
    },
    "DELETE /api/v1/mountdefs/{}": (_user, _given, key, ifMatch) => {
      check(`mountdefs ${key}`, ifMatch);
      mounts = mounts.filter(({ MountDefNum }) => MountDefNum !== key);
      show();
    },
    "POST /api/v1/mountdefs/Reorder": (_user, { Items }) => {
      for (const { MountDefNum, ItemOrder } of Items)
        mounts.find((one) => one.MountDefNum === MountDefNum).ItemOrder = ItemOrder;
      show();
    },
  };
}
