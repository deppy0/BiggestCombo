export default function legals(tile, remaining_steps, values, neighbors) {
  const actions = [];
  const adjacents = neighbors[tile];
  const rem_tile = remaining_steps[tile];
  const val_tile = values[tile];
  for (let i = 0; i < adjacents.length; i++) {
    const adj = adjacents[i];
    const rem_adj = remaining_steps[adj];
    if (rem_adj <= 0n)
      continue;
    const val_adj = values[adj];
    actions.push({
      from: tile,
      to: adj,
      partner: adj,
      bounces: 0n,
      returning: false,
      moves: 1n,
      gain: val_adj,
    });
    const pair_val = val_tile + val_adj;
    if (rem_tile > 0n && pair_val > 0n) {
      if (rem_adj > 1n) {
        const max_bounces = rem_tile < rem_adj - 1n ? rem_tile : rem_adj - 1n;
        const added_fwd = [];
        const addFwd = (b) => {
          if (b < 1n || b > max_bounces)
            return;
          for (let k = 0; k < added_fwd.length; k++)
            if (added_fwd[k] === b)
              return;
          added_fwd.push(b);
          actions.push({
            from: tile,
            to: adj,
            partner: adj,
            bounces: b,
            returning: false,
            moves: b * 2n + 1n,
            gain: (b + 1n) * val_adj + b * val_tile,
          });
        };
        addFwd(max_bounces);
        if (max_bounces >= 2n)
          addFwd(max_bounces - 1n);
        let reserve_adj = 0n;
        const adj_nbs = neighbors[adj];
        for (let j = 0; j < adj_nbs.length; j++) {
          const other = adj_nbs[j];
          if (other === tile || remaining_steps[other] <= 0n)
            continue;
          if (values[other] > val_tile && val_adj + values[other] > 0n)
            reserve_adj += remaining_steps[other];
        }
        if (reserve_adj > 0n && rem_adj - 1n > reserve_adj)
          addFwd(rem_adj - 1n - reserve_adj);

        if (max_bounces >= 4n)
          addFwd(max_bounces >> 1n);
      }
      // return-to-origin bounce
      const max_ret = rem_tile < rem_adj ? rem_tile : rem_adj;
      const added_ret = [];
      const addRet = (k) => {
        if (k < 1n || k > max_ret)
          return;
        for (let j = 0; j < added_ret.length; j++)
          if (added_ret[j] === k)
            return;
        added_ret.push(k);
        actions.push({
          from: tile,
          to: tile,
          partner: adj,
          bounces: k,
          returning: true,
          moves: k * 2n,
          gain: k * pair_val,
        });
      };
      addRet(max_ret);
      if (max_ret >= 2n && max_ret === rem_tile)
        addRet(max_ret - 1n);
      let reserve_tile = 0n;
      for (let j = 0; j < adjacents.length; j++) {
        const other = adjacents[j];
        if (other === adj || remaining_steps[other] <= 0n)
          continue;
        if (values[other] > val_adj && val_tile + values[other] > 0n)
          reserve_tile += remaining_steps[other];
      }
      if (reserve_tile > 0n && rem_tile > reserve_tile)
        addRet(rem_tile - reserve_tile);
    }
  }
  return actions;
}
